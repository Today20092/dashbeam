//! The share the node's control endpoint serves, so invited peers' downloads
//! reuse the warm control connection. Access is per share: only peers we sent
//! an invite for this share to (its recipients) get in, checked at the
//! handshake by `node::PairedOnlyHook` and again for as long as they're
//! connected, so revoking a recipient closes its connections.

use std::collections::HashSet;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use iroh::endpoint::Connection;
use iroh::protocol::{AcceptError, ProtocolHandler};
use iroh::EndpointId;
use iroh_blobs::Hash;
use protocol::ShareHandlers;
use tokio::sync::watch;

/// One share at a time, matching the app's single send slot.
#[derive(Debug, Clone, Default)]
pub(crate) struct ServedShare(Arc<Mutex<Option<Entry>>>);

#[derive(Debug)]
struct Entry {
    id: u64,
    hash: Hash,
    handlers: ShareHandlers,
    /// Dropped with the entry, which ends every connection's wait below.
    recipients: watch::Sender<HashSet<EndpointId>>,
}

/// Serves the share until dropped, then closes connections still pulling it.
#[must_use = "the share stops being served when this is dropped"]
#[derive(Debug)]
pub struct ServedShareGuard {
    share: ServedShare,
    id: u64,
}

impl Drop for ServedShareGuard {
    fn drop(&mut self) {
        let mut slot = self.share.lock();
        if slot.as_ref().is_some_and(|entry| entry.id == self.id) {
            *slot = None;
        }
    }
}

impl ServedShare {
    fn lock(&self) -> MutexGuard<'_, Option<Entry>> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Replaces any earlier share, closing its connections.
    pub(crate) fn serve(&self, hash: Hash, handlers: ShareHandlers) -> ServedShareGuard {
        static NEXT_ID: AtomicU64 = AtomicU64::new(0);
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        *self.lock() = Some(Entry {
            id,
            hash,
            handlers,
            recipients: watch::Sender::new(HashSet::new()),
        });
        ServedShareGuard {
            share: self.clone(),
            id,
        }
    }

    /// Lets `peer` pull the share if it is still `hash`. Returns whether it was.
    pub(crate) fn add_recipient(&self, hash: Hash, peer: EndpointId) -> bool {
        let slot = self.lock();
        let Some(entry) = slot.as_ref().filter(|entry| entry.hash == hash) else {
            return false;
        };
        entry.recipients.send_modify(|set| {
            set.insert(peer);
        });
        true
    }

    pub(crate) fn is_recipient(&self, peer: &EndpointId) -> bool {
        self.lock()
            .as_ref()
            .is_some_and(|entry| entry.recipients.borrow().contains(peer))
    }

    /// Takes `peer` off the share and closes its open connections to it.
    pub(crate) fn revoke(&self, peer: &EndpointId) {
        if let Some(entry) = self.lock().as_ref() {
            entry.recipients.send_if_modified(|set| set.remove(peer));
        }
    }

    fn current(&self) -> Option<(ShareHandlers, watch::Receiver<HashSet<EndpointId>>)> {
        self.lock()
            .as_ref()
            .map(|entry| (entry.handlers.clone(), entry.recipients.subscribe()))
    }
}

/// Routes a blobs or metadata connection to the share being served.
#[derive(Debug, Clone)]
pub(crate) struct ServedShareProtocol {
    pub(crate) share: ServedShare,
    pub(crate) metadata: bool,
}

impl ProtocolHandler for ServedShareProtocol {
    async fn accept(&self, connection: Connection) -> Result<(), AcceptError> {
        let remote = connection.remote_id();
        let Some((handlers, mut recipients)) = self.share.current() else {
            connection.close(404u32.into(), b"nothing shared");
            return Ok(());
        };
        let conn = connection.clone();
        let serve = async {
            if self.metadata {
                handlers.accept_metadata(connection).await
            } else {
                handlers.accept_blobs(connection).await
            }
        };
        // Biased so a revoked peer (or one that never was a recipient) is
        // closed before its connection is served at all.
        tokio::select! {
            biased;
            // Also fires, with an error, once the share stops.
            _ = recipients.wait_for(|set| !set.contains(&remote)) => {
                conn.close(403u32.into(), b"not a recipient of this share");
                Ok(())
            }
            result = serve => result,
        }
    }
}

