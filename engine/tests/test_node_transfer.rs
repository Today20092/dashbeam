//! Shares served from the node's control endpoint (#20).
//!
//! These bind real endpoints, so run with `--test-threads=1`.

mod common;

use common::{spawn_node, spawn_paired_nodes, TestFixture};
use engine::{start_share_items, Discoverability, FileMetadata, ReceiveOptions, SendOptions};
use iroh::endpoint::{Connection, ConnectionError};
use iroh::EndpointAddr;
use iroh_blobs::ticket::BlobTicket;
use std::str::FromStr;
use std::time::Duration;

/// A refused peer's connection is closed with 403 right after the handshake;
/// an admitted one stays open waiting for its request.
async fn refused(conn: anyhow::Result<Connection>) -> bool {
    let Ok(conn) = conn else { return true };
    match tokio::time::timeout(Duration::from_secs(5), conn.closed()).await {
        Ok(ConnectionError::ApplicationClosed(close)) => close.error_code == 403u32.into(),
        Ok(_) => true,
        Err(_) => false,
    }
}

/// Strangers and invite-link redeemers can't pull files from the control
/// endpoint, even while the gates that admit them to the control ALPN
/// (a live invite link, `Everyone`) are open. A paired peer can.
#[tokio::test]
async fn only_paired_peers_reach_the_served_share() {
    let (alice, bob) = spawn_paired_nodes().await;
    let alice_id = alice.endpoint_id();
    alice.set_discoverability(Discoverability::Everyone).await;

    let redeemer = spawn_node("dave").await;
    let link = alice.create_invite_link().await.expect("create link");
    assert!(redeemer.accept_invite_link(&link).await.expect("redeem link"));
    // Keep a link live so its gate is open during the checks.
    alice.create_invite_link().await.expect("second link");
    let stranger = spawn_node("carol").await;

    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"hello");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    for alpn in [iroh_blobs::ALPN, engine::METADATA_ALPN] {
        let name = String::from_utf8_lossy(alpn);
        assert!(
            refused(stranger.dial_for_tests(&alice_id, alpn).await).await,
            "stranger reached {name}"
        );
        assert!(
            refused(redeemer.dial_for_tests(&alice_id, alpn).await).await,
            "link redeemer reached {name}"
        );
        assert!(
            !refused(bob.dial_for_tests(&alice_id, alpn).await).await,
            "paired peer refused on {name}"
        );
    }
}

/// A ticket for the sender's control endpoint and the given share.
fn control_ticket(sender_id: &str, share_ticket: &str) -> String {
    let ticket = BlobTicket::from_str(share_ticket).expect("share ticket");
    let id = iroh::EndpointId::from_str(sender_id).expect("sender id");
    BlobTicket::new(EndpointAddr::new(id), ticket.hash(), ticket.format()).to_string()
}

/// A paired receiver fetches metadata and the payload over its node's
/// endpoint, which stays open afterwards. QR tickets keep fresh endpoints.
#[tokio::test]
async fn a_paired_peer_downloads_over_the_control_endpoint() {
    let (alice, bob) = spawn_paired_nodes().await;
    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"over the warm path");
    let metadata = FileMetadata {
        file_name: "a.txt".into(),
        item_count: 1,
        size: 18,
        thumbnail: None,
        mime_type: Some("text/plain".into()),
        items: None,
    };
    let share = start_share_items(vec![file], SendOptions::default(), &None, Some(metadata))
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    assert!(
        bob.transfer_endpoint(&share.ticket).await.is_none(),
        "a per-share ticket must not get the node endpoint"
    );
    let ticket = control_ticket(&alice.endpoint_id(), &share.ticket);
    let endpoint = bob.transfer_endpoint(&ticket).await.expect("paired sender");
    let addr = BlobTicket::from_str(&ticket).unwrap().addr().clone();
    let fetched = engine::fetch_metadata_on(&endpoint, addr)
        .await
        .expect("metadata over the control endpoint");
    assert_eq!(fetched.file_name, "a.txt");

    let out = fixture.output_dir();
    let (_cancel, cancel_rx) = common::no_cancel();
    engine::download_with_conflict_choice(
        ticket,
        ReceiveOptions {
            output_dir: Some(out.clone()),
            ..Default::default()
        },
        None,
        cancel_rx,
        None,
        Some(endpoint.clone()),
    )
    .await
    .expect("download over the control endpoint");
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"over the warm path");
    assert!(!endpoint.is_closed(), "the node endpoint stays open");
}
