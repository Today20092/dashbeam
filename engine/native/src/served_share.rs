//! The share the node's control endpoint serves to paired and Nearby peers,
//! so their downloads reuse the warm control connection. Who may connect is
//! decided by `node::PairedOnlyHook`; this only routes to the current share.

use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use iroh::endpoint::Connection;
use iroh::protocol::{AcceptError, ProtocolHandler};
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
    /// Closes when the guard drops, i.e. the share stopped.
    stopped: watch::Receiver<()>,
}

/// Serves the share until dropped, then closes connections still pulling it.
#[must_use = "the share stops being served when this is dropped"]
#[derive(Debug)]
pub struct ServedShareGuard {
    share: ServedShare,
    id: u64,
    _stop: watch::Sender<()>,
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

    pub(crate) fn serve(&self, hash: Hash, handlers: ShareHandlers) -> ServedShareGuard {
        static NEXT_ID: AtomicU64 = AtomicU64::new(0);
        let id = NEXT_ID.fetch_add(1, Ordering::Relaxed);
        let (stop, stopped) = watch::channel(());
        *self.lock() = Some(Entry {
            id,
            hash,
            handlers,
            stopped,
        });
        ServedShareGuard {
            share: self.clone(),
            id,
            _stop: stop,
        }
    }

    pub(crate) fn hash(&self) -> Option<Hash> {
        self.lock().as_ref().map(|entry| entry.hash)
    }

    fn current(&self) -> Option<(ShareHandlers, watch::Receiver<()>)> {
        self.lock()
            .as_ref()
            .map(|entry| (entry.handlers.clone(), entry.stopped.clone()))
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
        let Some((handlers, mut stopped)) = self.share.current() else {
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
        tokio::select! {
            result = serve => result,
            // Never sent on: this resolves only once the guard is dropped.
            _ = stopped.changed() => {
                conn.close(0u32.into(), b"share stopped");
                Ok(())
            }
        }
    }
}
