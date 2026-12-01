use protocol::events::{self, TransferCompletion};
use protocol::{
    download_to_store, get_or_create_secret, AppHandle, DiscoveryModeOption, ReceiveOptions,
};
use iroh::endpoint::presets;
use iroh::{
    address_lookup::{dns::DnsAddressLookup, pkarr::PkarrResolver},
    Endpoint,
};
use iroh_blobs::api::blobs::ExportMode;
use iroh_blobs::ticket::BlobTicket;
use std::str::FromStr;
use tokio::select;
use crate::export::{export_to_directory, find_conflicts, ConflictPolicy};
use crate::storage;
use crate::types::ReceiveResult;

fn emit_event_with_payload(app_handle: &AppHandle, event_name: &str, payload: &str) {
    if let Some(handle) = app_handle {
        if let Err(e) = handle.emit_event_with_payload(event_name, payload) {
            tracing::warn!("Failed to emit event {} with payload: {}", event_name, e);
        }
    }
}

/// How long a receive waits for the keep-both / replace answer before it keeps both.
const CONFLICT_CHOICE_WAIT: std::time::Duration = std::time::Duration::from_secs(10 * 60);

/// Receive and keep both copies of any file whose name is taken.
pub async fn download(
    ticket_str: String,
    options: ReceiveOptions,
    app_handle: AppHandle,
    cancel_rx: tokio::sync::oneshot::Receiver<()>,
) -> anyhow::Result<ReceiveResult> {
    download_with_conflict_choice(ticket_str, options, app_handle, cancel_rx, None, None).await
}

/// [`protocol::fetch_metadata`], over `node_route` first when given (see
/// [`download_with_conflict_choice`]), falling back to `ticket` on a fresh endpoint.
pub async fn fetch_metadata_routed(
    ticket: String,
    options: ReceiveOptions,
    node_route: Option<(Endpoint, String)>,
) -> anyhow::Result<protocol::FileMetadata> {
    if let Some((endpoint, node_ticket)) = node_route {
        let addr = BlobTicket::from_str(&node_ticket)?.addr().clone();
        match protocol::fetch_metadata_on(&endpoint, addr).await {
            Ok(metadata) => return Ok(metadata),
            Err(e) => tracing::warn!("control-endpoint route failed, using the share ticket: {e:#}"),
        }
    }
    protocol::fetch_metadata(ticket, options).await
}

/// Like [`download`], but when names are taken at the destination it emits
/// `receive-conflicts-pending` and waits on `conflict_choice` before writing.
/// No answer (dropped sender or timeout) keeps both.
///
/// `node_route` (from `NodeService::transfer_route`) is tried first, over the
/// node's warm control connection; that endpoint is left open. If it fails,
/// `ticket_str` is received on a fresh endpoint, resuming whatever the route
/// already fetched (the store is keyed by hash).
pub async fn download_with_conflict_choice(
    ticket_str: String,
    options: ReceiveOptions,
    app_handle: AppHandle,
    cancel_rx: tokio::sync::oneshot::Receiver<()>,
    mut conflict_choice: Option<tokio::sync::oneshot::Receiver<ConflictPolicy>>,
    node_route: Option<(Endpoint, String)>,
) -> anyhow::Result<ReceiveResult> {
    let ticket = BlobTicket::from_str(&ticket_str)?;
    let addr = ticket.addr().clone();
    let secret_key = get_or_create_secret()?;

    let custom_infra =
        protocol::uses_custom_infra(&options.discovery_mode, &options.relay_mode);
    let mut builder =
        protocol::with_system_ca_if_custom(Endpoint::builder(presets::Minimal), custom_infra)
            .alpns(vec![])
            .secret_key(secret_key)
            .relay_mode(options.relay_mode.clone().into());

    if ticket.addr().relay_urls().count() == 0 && ticket.addr().ip_addrs().count() == 0 {
        builder = match &options.discovery_mode {
            DiscoveryModeOption::Custom {
                pkarr_relay_url,
                dns_origin,
            } => {
                let mut builder =
                    builder.address_lookup(PkarrResolver::builder(pkarr_relay_url.clone()));
                if let Some(origin) = dns_origin {
                    builder = builder.address_lookup(DnsAddressLookup::builder(origin.clone()));
                }
                builder
            }
            DiscoveryModeOption::Default => {
                builder.address_lookup(DnsAddressLookup::n0_dns())
            }
        };
    }
    if let Some(addr) = options.magic_ipv4_addr {
        builder = builder.bind_addr(addr)?;
    }
    if let Some(addr) = options.magic_ipv6_addr {
        builder = builder.bind_addr(addr)?;
    }

    // Bound only when needed: not at all if the node route succeeds.
    let fresh = tokio::sync::OnceCell::<Endpoint>::new();
    let close_endpoint = || async {
        if let Some(endpoint) = fresh.get() {
            endpoint.close().await;
        }
    };
    let output_dir = options
        .output_dir
        .clone()
        .unwrap_or_else(|| dirs::download_dir().unwrap_or_else(|| std::env::current_dir().unwrap()));
    let recv_store =
        storage::create_recv_store(&ticket.hash().to_hex().to_string(), &output_dir).await?;
    // Same volume as the destination: move the blobs into place. From the temp
    // dir the volumes may differ, so copy as before.
    let export_mode = if recv_store.in_destination {
        ExportMode::TryReference
    } else {
        ExportMode::Copy
    };
    let db = recv_store.store;
    let mut cleanup_guard = storage::recv_cleanup_guard(recv_store.path);
    let db2 = db.clone();
    // Once export starts moving blobs out, the store points at the user's
    // files and cannot be resumed from; a failure past this point deletes it.
    let moved_out = std::sync::atomic::AtomicBool::new(false);
    let keep_for_resume = || !moved_out.load(std::sync::atomic::Ordering::Relaxed);

    let transfer = async {
        let mut routed = None;
        if let Some((node_endpoint, node_ticket)) = &node_route {
            let node_ticket = BlobTicket::from_str(node_ticket)?;
            let node_addr = node_ticket.addr().clone();
            match download_to_store(node_ticket, node_addr, node_endpoint, db.as_ref(), &app_handle)
                .await
            {
                Ok(downloaded) => routed = Some(downloaded),
                Err(e) => tracing::warn!("control-endpoint route failed, using the share ticket: {e:#}"),
            }
        }
        let downloaded = match routed {
            Some(downloaded) => downloaded,
            None => {
                let endpoint = fresh.get_or_try_init(|| builder.bind()).await?;
                download_to_store(ticket, addr, endpoint, db.as_ref(), &app_handle).await?
            }
        };

        let policy = match conflict_choice.take() {
            Some(choice) => {
                let taken = find_conflicts(&downloaded.collection, &output_dir)?;
                if taken.is_empty() {
                    ConflictPolicy::KeepBoth
                } else {
                    let payload = serde_json::to_string(&taken).unwrap_or_else(|_| "[]".into());
                    emit_event_with_payload(&app_handle, events::RECEIVE_CONFLICTS_PENDING, &payload);
                    match tokio::time::timeout(CONFLICT_CHOICE_WAIT, choice).await {
                        Ok(Ok(policy)) => policy,
                        _ => ConflictPolicy::KeepBoth,
                    }
                }
            }
            None => ConflictPolicy::KeepBoth,
        };

        let export_start = std::time::Instant::now();
        if export_mode == ExportMode::TryReference {
            moved_out.store(true, std::sync::atomic::Ordering::Relaxed);
        }
        let conflicts =
            export_to_directory(&db, downloaded.collection, &output_dir, export_mode, policy).await?;
        let export_duration_ms =
            protocol::duration_ms(export_start.elapsed().as_secs_f64());

        if !conflicts.is_empty() {
            let payload = serde_json::to_string(&conflicts).unwrap_or_else(|_| "[]".to_string());
            emit_event_with_payload(&app_handle, events::RECEIVE_CONFLICTS, &payload);
        }

        // Writing the files out to disk is a separate cost from the transfer;
        // report them apart so both ends can compare like with like.
        // `outputDir` is where the bytes actually landed. The UI cannot re-derive
        // it once an auto-accepted transfer files itself under a per-device
        // subfolder, so "Open" would otherwise reveal the wrong directory.
        // Emitted only here, after export, so a failed export never reads as completed.
        let completion = TransferCompletion {
            duration_ms: Some(downloaded.download_duration_ms),
            export_ms: Some(export_duration_ms),
            bytes: Some(downloaded.payload_size),
            output_dir: Some(output_dir.to_string_lossy().into_owned()),
            ..Default::default()
        };
        match serde_json::to_string(&completion) {
            Ok(payload) => {
                emit_event_with_payload(&app_handle, events::RECEIVE_COMPLETED, &payload)
            }
            Err(e) => tracing::warn!("Failed to serialize receive-completed payload: {e}"),
        }

        anyhow::Ok((
            downloaded.total_files,
            downloaded.payload_size,
            downloaded.stats,
            conflicts.len(),
        ))
    };

    let (total_files, payload_size, _stats, conflict_count) = match select! {
        result = transfer => result,
        _ = cancel_rx => {
            if keep_for_resume() {
                tracing::info!("Download cancelled by user — preserving partial store for resume");
                cleanup_guard.disarm();
            }
            db2.shutdown().await?;
            close_endpoint().await;
            anyhow::bail!("cancelled");
        }
    } {
        Ok(values) => {
            close_endpoint().await;
            // Release the store's files before the guard deletes the directory;
            // Windows cannot remove files that are still open.
            if let Err(e) = db2.shutdown().await {
                tracing::warn!("recv store did not shut down cleanly: {e}");
            }
            values
        }
        Err(e) => {
            tracing::error!("Download operation failed: {e}");
            close_endpoint().await;
            if keep_for_resume() {
                cleanup_guard.disarm();
            }
            db2.shutdown().await?;
            anyhow::bail!("error: {e}");
        }
    };

    let message = if conflict_count > 0 {
        format!(
            "Downloaded {} files, {} bytes ({} name conflicts auto-resolved)",
            total_files, payload_size, conflict_count
        )
    } else {
        format!("Downloaded {} files, {} bytes", total_files, payload_size)
    };

    Ok(ReceiveResult {
        message,
        file_path: output_dir,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::send::start_share;
    use protocol::{
        AddrInfoOptions, FileMetadata, RelayModeOption, SendOptions,
    };
    use std::io::Write;
    use std::sync::Arc;
    use tempfile::NamedTempFile;

    #[tokio::test]
    async fn test_fetch_metadata_e2e() {
        let mut temp_file = NamedTempFile::new().unwrap();
        write!(temp_file, "metadata e2e test content").unwrap();
        let temp_path = temp_file.path().to_path_buf();

        let expected_metadata = FileMetadata {
            file_name: "test_e2e_file.txt".into(),
            item_count: 1,
            size: 25,
            thumbnail: Some("data:image/jpeg;base64,e2e_test_thumbnail=".into()),
            mime_type: Some("text/plain".into()),
            items: None,
        };

        let send_opts = SendOptions {
            relay_mode: RelayModeOption::Default,
            discovery_mode: Default::default(),
            ticket_type: AddrInfoOptions::RelayAndAddresses,
            magic_ipv4_addr: None,
            magic_ipv6_addr: None,
        };

        let result = start_share(temp_path, send_opts, None, Some(expected_metadata.clone()))
            .await
            .expect("Failed to start share");

        let recv_opts = ReceiveOptions {
            output_dir: None,
            relay_mode: RelayModeOption::Default,
            discovery_mode: Default::default(),
            magic_ipv4_addr: None,
            magic_ipv6_addr: None,
        };

        let fetched = protocol::fetch_metadata(result.ticket, recv_opts)
            .await
            .expect("Failed to fetch metadata from node");

        assert_eq!(fetched.file_name, expected_metadata.file_name);
        assert_eq!(fetched.size, expected_metadata.size);
        assert_eq!(fetched.thumbnail, expected_metadata.thumbnail);
        assert_eq!(fetched.mime_type, expected_metadata.mime_type);
    }

    /// Records event names so a test can count them per emitter.
    #[derive(Default)]
    struct Recorder(std::sync::Mutex<Vec<String>>);

    impl Recorder {
        fn count(&self, name: &str) -> usize {
            self.0
                .lock()
                .unwrap()
                .iter()
                .filter(|n| n.as_str() == name)
                .count()
        }
    }

    impl protocol::EventEmitter for Recorder {
        fn emit_event(&self, event_name: &str) -> Result<(), String> {
            self.0.lock().unwrap().push(event_name.to_string());
            Ok(())
        }

        fn emit_event_with_payload(&self, event_name: &str, _payload: &str) -> Result<(), String> {
            self.emit_event(event_name)
        }
    }

    /// Data already in the store must not produce receive-completed from the
    /// protocol layer: `download` emits it once, after export.
    #[tokio::test]
    async fn download_to_store_with_local_data_defers_completion() {
        let mut temp_file = NamedTempFile::new().unwrap();
        write!(temp_file, "already local").unwrap();
        let send_opts = SendOptions {
            relay_mode: RelayModeOption::Default,
            ticket_type: AddrInfoOptions::RelayAndAddresses,
            ..Default::default()
        };
        let share = start_share(temp_file.path().to_path_buf(), send_opts, None, None)
            .await
            .expect("Failed to start share");
        let ticket = BlobTicket::from_str(&share.ticket).unwrap();
        let addr = ticket.addr().clone();
        let endpoint = Endpoint::builder(presets::Minimal)
            .relay_mode(RelayModeOption::Default.into())
            .bind()
            .await
            .unwrap();
        let output_dir = tempfile::tempdir().unwrap();
        let recv =
            storage::create_recv_store(&ticket.hash().to_hex().to_string(), output_dir.path())
                .await
                .unwrap();
        let db = recv.store;

        // First pass pulls the payload from the sender into the store.
        let first: AppHandle = Some(Arc::new(Recorder::default()));
        download_to_store(ticket.clone(), addr.clone(), &endpoint, db.as_ref(), &first)
            .await
            .expect("first download should succeed");

        // Second pass finds the data local and takes the already-complete branch.
        let recorder = Arc::new(Recorder::default());
        let app: AppHandle = Some(recorder.clone());
        download_to_store(ticket, addr, &endpoint, db.as_ref(), &app)
            .await
            .expect("local download should succeed");

        assert_eq!(recorder.count("receive-started"), 1);
        assert_eq!(
            recorder.count("receive-completed"),
            0,
            "download_to_store must not emit receive-completed before export"
        );
        endpoint.close().await;
        let _ = db.shutdown().await;
    }
}
