use std::collections::HashMap;
use std::sync::Arc;

use iroh::endpoint::Endpoint;
use iroh::{EndpointAddr, EndpointId, TransportAddr};
use protocol::{apply_options, AddrInfoOptions, AppHandle, ControlMessage};

use crate::device_identity::{DeviceIdentity, PairedDeviceStore};

pub fn build_control_connect_addr(
    endpoint: &Endpoint,
    remote: EndpointId,
    stored_relay: Option<&str>,
) -> EndpointAddr {
    let mut addr = EndpointAddr::from(remote);
    if let Some(relay) = stored_relay {
        if let Ok(url) = relay.parse() {
            addr.addrs.insert(TransportAddr::Relay(url));
        }
    }
    let mut local = endpoint.addr();
    apply_options(&mut local, AddrInfoOptions::Relay);
    if let Some(relay) = local.relay_urls().next() {
        addr.addrs.insert(TransportAddr::Relay(relay.clone()));
    }

    addr
}

/// Payload for `paired-invite-received`. Every invite reader builds it here.
pub fn paired_invite_received_payload(
    remote_endpoint_id: &str,
    blob_ticket: &str,
    file_count: u32,
    total_size: u64,
    sender_name: &str,
) -> serde_json::Value {
    serde_json::json!({
        "blob_ticket": blob_ticket,
        "file_count": file_count,
        "total_size": total_size,
        "sender_name": sender_name,
        "remote_endpoint_id": remote_endpoint_id,
    })
}

/// Emit `paired-invite-received` to the frontend (shared by inbound and outbound readers).
/// The ticket an invite's receiver should use, and whether it is the
/// sender's control-endpoint ticket. That one is taken only when it points at
/// `sender`, the connection's verified id, so a peer can't make us dial a
/// third party from our control endpoint.
pub(crate) fn invite_ticket(
    sender: &iroh::EndpointId,
    blob_ticket: String,
    node_ticket: Option<String>,
) -> (String, bool) {
    use std::str::FromStr;
    let points_at_sender = |ticket: &str| {
        iroh_blobs::ticket::BlobTicket::from_str(ticket)
            .is_ok_and(|ticket| ticket.addr().id == *sender)
    };
    match node_ticket {
        Some(ticket) if points_at_sender(&ticket) => (ticket, true),
        _ => (blob_ticket, false),
    }
}

pub fn emit_paired_invite_received(
    app_handle: &AppHandle,
    remote_endpoint_id: &str,
    blob_ticket: &str,
    file_count: u32,
    total_size: u64,
    sender_name: &str,
) {
    let payload = paired_invite_received_payload(
        remote_endpoint_id,
        blob_ticket,
        file_count,
        total_size,
        sender_name,
    );

    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("paired-invite-received", &payload.to_string());
}

/// Emit `device-paired` with the peer's name. The payload is additive —
/// existing listeners ignore it — and lets the shell name the device in an
/// OS notification instead of saying "a device".
pub fn emit_device_paired(app_handle: &AppHandle, display_name: &str) {
    let payload = serde_json::json!({ "display_name": display_name });

    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("device-paired", &payload.to_string());
}

/// Emit `nearby-pair-request-received` when an unpaired peer asks to pair (no files).
pub fn emit_nearby_pair_request(
    app_handle: &AppHandle,
    remote_endpoint_id: &str,
    sender_name: &str,
    device_type: &str,
    os: &str,
) {
    let payload = serde_json::json!({
        "remote_endpoint_id": remote_endpoint_id,
        "sender_name": sender_name,
        "device_type": device_type,
        "os": os,
    });

    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("nearby-pair-request-received", &payload.to_string());
}

/// Emit `paired-invite-response` so the sender UI can toast accept/decline.
///
/// `fallback_name` covers the Nearby decline case: a peer that declines never
/// becomes a `PairedDevice`, so `paired_store` has no name to resolve.
pub fn emit_paired_invite_response(
    app_handle: &AppHandle,
    paired_store: &PairedDeviceStore,
    remote_endpoint_id: &str,
    response: &str,
    fallback_name: Option<String>,
) {
    let display_name = paired_store
        .get(remote_endpoint_id)
        .ok()
        .flatten()
        .map(|d| d.display_name)
        .or(fallback_name);
    let payload = serde_json::json!({
        "endpoint_id": remote_endpoint_id,
        "display_name": display_name,
        "response": response,
    });

    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("paired-invite-response", &payload.to_string());
}

/// Payload for `device-unpaired` when the peer unpaired us (its signed `Forget`).
pub fn device_unpaired_remote_payload(endpoint_id: &str, display_name: &str) -> serde_json::Value {
    serde_json::json!({
        "endpoint_id": endpoint_id,
        "display_name": display_name,
        "reason": "remote",
    })
}

/// Payload for `device-unpaired` when this device forgot the peer. It has no
/// `display_name` key, unlike the remote variant.
pub fn device_unpaired_local_payload(endpoint_id: &str) -> serde_json::Value {
    serde_json::json!({
        "endpoint_id": endpoint_id,
        "reason": "local",
    })
}

/// Emit `device-unpaired` for a remote unpair (the peer sent `Forget`, or refused us as unpaired).
pub fn emit_device_unpaired_remote(app_handle: &AppHandle, endpoint_id: &str, display_name: &str) {
    let payload = device_unpaired_remote_payload(endpoint_id, display_name);
    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("device-unpaired", &payload.to_string());
}

/// Emit `device-unpaired` for a local forget.
pub fn emit_device_unpaired_local(app_handle: &AppHandle, endpoint_id: &str) {
    let payload = device_unpaired_local_payload(endpoint_id);
    let Some(handle) = app_handle else {
        return;
    };
    let _ = handle.emit_event_with_payload("device-unpaired", &payload.to_string());
}

/// Applies a peer's `Recognition`. Only a signature that verifies against this
/// connection's keying material touches the record and marks the peer online.
/// Returns whether the signature verified.
pub fn apply_recognition(
    presence: &Arc<std::sync::RwLock<HashMap<String, bool>>>,
    app_handle: &AppHandle,
    paired_store: &PairedDeviceStore,
    remote: &EndpointId,
    keying: &[u8],
    signature: &str,
) -> bool {
    if !protocol::verify_challenge(remote, keying, signature) {
        return false;
    }
    let remote_id = remote.to_string();
    let now = protocol::identity::unix_now_ms();
    let _ = paired_store.touch(&remote_id, now);
    set_presence(presence, app_handle, paired_store, &remote_id, true);
    true
}

/// The `Profile` message this device sends its paired peers.
pub fn profile_message(identity: &DeviceIdentity) -> ControlMessage {
    let (profile_name, photo, updated_at) = identity.profile();
    ControlMessage::Profile {
        profile_name,
        photo,
        updated_at,
    }
}

/// Applies a paired peer's `Profile`: stores it on the peer's record and, when
/// the peer is one of the user's own devices, adopts it if newer than ours.
/// Invalid names or photos are dropped whole — this is a trust boundary.
pub fn apply_peer_profile(
    identity: &DeviceIdentity,
    paired_store: &PairedDeviceStore,
    app_handle: &AppHandle,
    remote_id: &str,
    profile_name: &str,
    photo: Option<&str>,
    updated_at: u64,
) {
    let Ok(name) = protocol::normalize_profile_name(profile_name) else {
        return;
    };
    if photo.is_some_and(|p| protocol::validate_photo(p).is_err()) {
        return;
    }
    let Ok(Some(device)) = paired_store.get(remote_id) else {
        return;
    };
    if matches!(paired_store.update_profile(remote_id, &name, photo), Ok(Some(_))) {
        emit_simple(app_handle, "paired-devices-changed");
    }
    if device.relationship == protocol::Relationship::Mine
        && matches!(identity.adopt_synced_profile(&name, photo, updated_at), Ok(true))
    {
        emit_simple(app_handle, "profile-updated");
    }
}

/// A record carrying only a peer's profile, with invalid parts dropped, for
/// struct-update syntax when storing a pairing (`..valid_profile(..)`).
pub fn valid_profile(profile_name: &str, photo: Option<&str>) -> protocol::PairedDevice {
    protocol::PairedDevice {
        profile_name: protocol::normalize_profile_name(profile_name).unwrap_or_default(),
        photo: photo
            .filter(|p| protocol::validate_photo(p).is_ok())
            .map(str::to_string),
        ..Default::default()
    }
}

/// Emit a payload-free event (listeners just re-fetch).
pub fn emit_simple(app_handle: &AppHandle, event: &str) {
    if let Some(handle) = app_handle {
        let _ = handle.emit_event(event);
    }
}

pub fn set_presence(
    presence: &Arc<std::sync::RwLock<HashMap<String, bool>>>,
    app_handle: &AppHandle,
    paired_store: &PairedDeviceStore,
    endpoint_id: &str,
    online: bool,
) {
    let changed = {
        let mut map = presence.write().expect("presence lock");
        let key = endpoint_id.to_lowercase();
        let prev = map.get(&key).copied();
        let changed = prev != Some(online);
        if changed {
            map.insert(key, online);
        }
        changed
    };

    if !changed {
        return;
    }
    let last_seen_at = paired_store
        .get(endpoint_id)
        .ok()
        .flatten()
        .map(|d| d.last_seen_at)
        .unwrap_or(0);
    let payload = serde_json::json!({
        "endpoint_id": endpoint_id,
        "online": online,
        "last_seen_at": last_seen_at,
    });

    if let Some(handle) = app_handle {
        let _ = handle.emit_event_with_payload("paired-device-presence", &payload.to_string());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paired_invite_payload_has_exact_keys() {
        let payload = paired_invite_received_payload("peer", "ticket", 3, 42, "Sender");
        assert_eq!(
            payload,
            serde_json::json!({
                "blob_ticket": "ticket",
                "file_count": 3,
                "total_size": 42,
                "sender_name": "Sender",
                "remote_endpoint_id": "peer",
            })
        );
    }

    #[test]
    fn remote_unpaired_payload_has_exact_keys() {
        let payload = device_unpaired_remote_payload("peer", "Phone");
        assert_eq!(
            payload,
            serde_json::json!({
                "endpoint_id": "peer",
                "display_name": "Phone",
                "reason": "remote",
            })
        );
    }

    #[test]
    fn local_unpaired_payload_has_no_display_name() {
        let payload = device_unpaired_local_payload("peer");
        assert_eq!(
            payload,
            serde_json::json!({
                "endpoint_id": "peer",
                "reason": "local",
            })
        );
        assert!(payload.get("display_name").is_none());
    }

    #[test]
    fn recognition_with_bad_signature_changes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let store = PairedDeviceStore::new(dir.path());
        let presence = Arc::new(std::sync::RwLock::new(HashMap::new()));
        let remote = iroh::SecretKey::generate().public();

        let verified = apply_recognition(&presence, &None, &store, &remote, b"keying", "00");

        assert!(!verified);
        assert!(presence.read().unwrap().is_empty());
    }

    #[test]
    fn recognition_with_valid_signature_marks_peer_online() {
        let dir = tempfile::tempdir().unwrap();
        let store = PairedDeviceStore::new(dir.path());
        let presence = Arc::new(std::sync::RwLock::new(HashMap::new()));
        let secret = iroh::SecretKey::generate();
        let remote = secret.public();
        let keying = b"keying";
        let signature = protocol::sign_challenge(&secret, keying);

        let verified = apply_recognition(&presence, &None, &store, &remote, keying, &signature);

        assert!(verified);
        let map = presence.read().unwrap();
        assert_eq!(map.get(&remote.to_string()), Some(&true));
    }
}
