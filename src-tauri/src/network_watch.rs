//! Android network-change forwarding.
//!
//! iroh's netmon can't observe route changes on Android, so a Wi-Fi ↔ mobile
//! switch leaves it on stale paths. The Kotlin plugin registers a
//! `ConnectivityManager.NetworkCallback` and pings this channel (debounced);
//! we then call `Endpoint::network_change()` on every live endpoint we hold.

use tauri::{ipc::Channel, AppHandle, Manager};
use tauri_plugin_native_utils::NativeUtilsExt;

use crate::state::AppStateMutex;

pub fn start(app: &AppHandle) {
    let handle = app.clone();
    let channel = Channel::new(move |_| {
        let handle = handle.clone();
        tauri::async_runtime::spawn(async move { notify(&handle).await });
        Ok(())
    });

    if let Err(error) = app.native_utils().watch_network(channel) {
        tracing::warn!(target: "dashbeam::_events::network::watch_failed", %error);
    }
}

async fn notify(app: &AppHandle) {
    let (node, share_endpoint) = {
        let state = app.state::<AppStateMutex>();
        let guard = state.lock().await;
        (
            guard.node.clone(),
            guard
                .current_share
                .as_ref()
                .map(|share| share.send_result.router.endpoint().clone()),
        )
    };

    tracing::info!(target: "dashbeam::_events::network::changed", "network changed");
    if let Some(node) = node {
        node.network_change().await;
    }
    if let Some(endpoint) = share_endpoint {
        endpoint.network_change().await;
    }
    // Receives from paired senders use the node's endpoint, notified above.
    // shortcut: ticket, QR and link receives build their own endpoint inside
    // engine::receive and aren't notified; expose it if those still stall
    // after a network switch.
}
