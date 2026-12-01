use crate::history::HistoryRecordingEmitter;
use crate::session::{SendGuard, Sessions};
use engine::{NodeService, SendResult, ServedShareGuard};
use std::sync::Arc;
use tokio::sync::Mutex;

/// Application state for managing sharing sessions
#[derive(Default)]
pub struct AppState {
    pub node: Option<Arc<NodeService>>,
    /// Set when device-node initialization fails (pairing unavailable; send/receive still work).
    pub node_init_error: Option<String>,
    pub current_share: Option<ShareHandle>,
    pub launch_intent: Option<String>,
    /// The send and receive slots. The slots are reserved through guards, so
    /// this needs no lock held across an await.
    pub sessions: Sessions,
}

/// Handle for an active sharing session
/// CRITICAL: This struct holds the router and temp_tag which keeps the server alive
pub struct ShareHandle {
    /// Also serves the share to its invited recipients from the node's
    /// control endpoint. Declared first so it drops before the store and its
    /// temp dir; `stop` takes it before shutting the router down.
    served: Option<ServedShareGuard>,
    pub ticket: String,
    pub send_result: SendResult,
    /// Present only while history recording is enabled. Held here so
    /// `stop_sharing` can close the row a broadcast share left open.
    pub recorder: Option<Arc<HistoryRecordingEmitter>>,
    /// Keeps the send slot taken until this share is stopped.
    _send_slot: SendGuard,
}

impl ShareHandle {
    pub fn new(
        ticket: String,
        send_result: SendResult,
        recorder: Option<Arc<HistoryRecordingEmitter>>,
        send_slot: SendGuard,
        served: Option<ServedShareGuard>,
    ) -> Self {
        Self {
            ticket,
            send_result,
            recorder,
            _send_slot: send_slot,
            served,
        }
    }

    /// Stop the sharing session and free its resources.
    pub async fn stop(&mut self) -> Result<(), String> {
        use std::time::Duration;

        // Close control-endpoint pulls first, so none outlive the router.
        self.served.take();
        match tokio::time::timeout(Duration::from_secs(2), self.send_result.router.shutdown()).await
        {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                tracing::warn!("Router shutdown error: {}", e);
            }
            Err(_) => {
                tracing::warn!("Router shutdown timeout after 2 seconds");
            }
        }

        let endpoint = self.send_result.router.endpoint();
        endpoint.close().await;

        Ok(())
    }
}

pub type AppStateMutex = Arc<Mutex<AppState>>;
