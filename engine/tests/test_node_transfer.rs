//! Shares served from the node's control endpoint (#20).
//!
//! These bind real endpoints, so run with `--test-threads=1`.

mod common;

use common::{spawn_node, spawn_paired_nodes, wait_until, MockEventEmitter, TestFixture, TestNode};
use engine::events::{PeerProgress, PeerState};
use engine::{start_share_items, Discoverability, FileMetadata, ReceiveOptions, SendOptions};
use iroh::endpoint::{Connection, ConnectionError};
use iroh_blobs::ticket::BlobTicket;
use std::str::FromStr;
use std::time::Duration;

const DEADLINE: Duration = Duration::from_secs(30);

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

/// Only peers invited to the served share can pull it from the control
/// endpoint. Not a paired peer that wasn't invited, a Nearby device we only
/// asked to pair, an invite-link redeemer or a stranger, even while the gates
/// that admit them to the control ALPN (a live link, `Everyone`) are open.
#[tokio::test]
async fn only_recipients_reach_the_served_share() {
    let (alice, bob) = spawn_paired_nodes().await;
    let alice_id = alice.endpoint_id();
    alice.set_discoverability(Discoverability::Everyone).await;

    let redeemer = spawn_node("dave").await;
    let link = alice.create_invite_link().await.expect("create link");
    assert!(redeemer.accept_invite_link(&link).await.expect("redeem link"));
    // Keep a link live so its gate is open during the checks.
    alice.create_invite_link().await.expect("second link");
    let stranger = spawn_node("carol").await;
    let asked = spawn_node("erin").await;
    asked.set_discoverability(Discoverability::Everyone).await;
    alice.inject_nearby_device_for_tests(&asked.endpoint_id()).await;
    assert!(alice
        .request_nearby_pair(&asked.endpoint_id())
        .await
        .expect("pair request"));

    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"hello");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    let alpns = [iroh_blobs::ALPN, engine::METADATA_ALPN];
    for alpn in alpns {
        let name = String::from_utf8_lossy(alpn);
        for (who, node) in [
            ("stranger", &stranger),
            ("link redeemer", &redeemer),
            ("pair-request target", &asked),
            ("uninvited paired peer", &bob),
        ] {
            assert!(
                refused(node.dial_for_tests(&alice_id, alpn).await).await,
                "{who} reached {name}"
            );
        }
    }

    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 5)
        .await
        .expect("invite");
    for alpn in alpns {
        assert!(
            !refused(bob.dial_for_tests(&alice_id, alpn).await).await,
            "invited peer refused on {}",
            String::from_utf8_lossy(alpn)
        );
    }
}

/// An invited paired receiver fetches metadata and the payload over its
/// node's endpoint, which stays open afterwards. QR tickets keep fresh ones.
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
        bob.transfer_route(&share.ticket).await.is_none(),
        "a ticket that came with no invite must not get the node endpoint"
    );
    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 18)
        .await
        .expect("invite");
    wait_until("bob to get the invite", DEADLINE, || invited_ticket(&bob).is_some()).await;
    let ticket = invited_ticket(&bob).unwrap();
    assert_eq!(ticket, share.ticket, "the UI keeps the share's own ticket");
    let (endpoint, node_ticket) = bob.transfer_route(&ticket).await.expect("paired sender");
    let addr = BlobTicket::from_str(&node_ticket).unwrap().addr().clone();
    let fetched = engine::fetch_metadata_on(&endpoint, addr)
        .await
        .expect("metadata over the control endpoint");
    assert_eq!(fetched.file_name, "a.txt");

    let out = fixture.output_dir();
    receive(&bob, ticket, out.clone()).await;
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"over the warm path");
    assert!(!endpoint.is_closed(), "the node endpoint stays open");
}

/// The ticket in the last `paired-invite-received` event `node` emitted.
fn invited_ticket(node: &TestNode) -> Option<String> {
    let event = node.events.events_with_name("paired-invite-received").pop()?;
    let payload: serde_json::Value = serde_json::from_str(event.payload.as_deref()?).ok()?;
    Some(payload["blob_ticket"].as_str()?.to_string())
}

/// The same share at an endpoint nobody runs, so a download can't succeed
/// through the fallback and hide a broken control route.
fn unreachable(ticket: &str) -> String {
    let ticket = BlobTicket::from_str(ticket).unwrap();
    let nowhere = iroh::SecretKey::generate().public();
    BlobTicket::new(nowhere.into(), ticket.hash(), ticket.format()).to_string()
}

async fn receive(node: &TestNode, ticket: String, out: std::path::PathBuf) {
    let route = node
        .transfer_route(&ticket)
        .await
        .expect("the inviting sender gets the node endpoint");
    let (_cancel, cancel_rx) = common::no_cancel();
    engine::download_with_conflict_choice(
        unreachable(&ticket),
        ReceiveOptions {
            output_dir: Some(out),
            ..Default::default()
        },
        None,
        cancel_rx,
        None,
        Some(route),
    )
    .await
    .expect("download over the control endpoint");
}

/// A paired invite carries the sender's control-endpoint ticket, and the
/// share's own progress reports the receiver by its device id and route.
#[tokio::test]
async fn a_paired_invite_is_served_from_the_control_endpoint() {
    let (alice, bob) = spawn_paired_nodes().await;
    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"paired");
    let emitter = MockEventEmitter::new();
    let app: engine::AppHandle = Some(emitter.clone());
    let share = start_share_items(vec![file], SendOptions::default(), &app, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 6)
        .await
        .expect("invite");
    wait_until("bob to get the invite", DEADLINE, || invited_ticket(&bob).is_some()).await;
    let ticket = invited_ticket(&bob).unwrap();
    let (_, node_ticket) = bob.transfer_route(&ticket).await.expect("offered");
    let sender = BlobTicket::from_str(&node_ticket).unwrap().addr().id.to_string();
    assert_eq!(sender, alice.endpoint_id(), "routed to alice's control endpoint");

    let out = fixture.output_dir();
    receive(&bob, ticket, out.clone()).await;
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"paired");

    let bob_id = bob.endpoint_id();
    wait_until("alice's share to report bob completed", DEADLINE, || {
        emitter
            .events_with_name(engine::events::PEER_PROGRESS)
            .iter()
            .filter_map(|e| serde_json::from_str::<PeerProgress>(e.payload.as_deref()?).ok())
            .any(|p| p.endpoint_id == bob_id && p.state == PeerState::Completed && p.route.is_some())
    })
    .await;
}

/// A Nearby invitee can pull over the control endpoint before it has
/// answered the invite; a QR share's ticket is left alone.
#[tokio::test]
async fn a_nearby_invitee_pulls_from_the_control_endpoint() {
    let alice = spawn_node("alice").await;
    let carol = spawn_node("carol").await;
    carol.set_discoverability(Discoverability::Everyone).await;
    alice.inject_nearby_device_for_tests(&carol.endpoint_id()).await;

    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"nearby");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    assert!(alice
        .invite_nearby_device(&carol.endpoint_id(), &share.ticket, 1, 6)
        .await
        .expect("invite"));
    wait_until("carol to get the invite", DEADLINE, || invited_ticket(&carol).is_some()).await;
    let ticket = invited_ticket(&carol).unwrap();

    let out = fixture.output_dir();
    receive(&carol, ticket, out.clone()).await;
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"nearby");
}

/// A network rebuild (here: discoverability `Off`) replaces the control
/// endpoint; the share stays served from the new one.
#[tokio::test]
async fn the_share_stays_served_across_a_network_rebuild() {
    let (alice, bob) = spawn_paired_nodes().await;
    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"rebuilt");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);

    alice.set_discoverability(Discoverability::Off).await;
    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 7)
        .await
        .expect("invite after rebuild");
    wait_until("bob to get the invite", DEADLINE, || invited_ticket(&bob).is_some()).await;

    let out = fixture.output_dir();
    receive(&bob, invited_ticket(&bob).unwrap(), out.clone()).await;
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"rebuilt");
}

/// Whether `conn` is closed with 403 within a few seconds.
async fn closed_403(conn: &Connection) -> bool {
    matches!(
        tokio::time::timeout(Duration::from_secs(5), conn.closed()).await,
        Ok(ConnectionError::ApplicationClosed(close)) if close.error_code == 403u32.into()
    )
}

/// Unpairing or blocking a recipient closes the download it already has
/// open, rather than only refusing its next handshake.
#[tokio::test]
async fn unpairing_or_blocking_closes_open_transfers() {
    let (alice, bob) = spawn_paired_nodes().await;
    let carol = spawn_node("carol").await;
    carol.set_discoverability(Discoverability::Everyone).await;
    alice.inject_nearby_device_for_tests(&carol.endpoint_id()).await;
    let alice_id = alice.endpoint_id();

    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"revoked");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);
    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 7)
        .await
        .expect("invite bob");
    assert!(alice
        .invite_nearby_device(&carol.endpoint_id(), &share.ticket, 1, 7)
        .await
        .expect("invite carol"));

    let bobs = bob.dial_for_tests(&alice_id, engine::METADATA_ALPN).await.unwrap();
    let carols = carol.dial_for_tests(&alice_id, engine::METADATA_ALPN).await.unwrap();
    assert!(!closed_403(&bobs).await, "an invited peer stays connected");

    alice.forget_paired(&bob.endpoint_id()).await.expect("forget bob");
    assert!(closed_403(&bobs).await, "unpairing closes the open connection");

    alice
        .decline_nearby_invite(&carol.endpoint_id(), true)
        .await
        .expect("block carol");
    assert!(closed_403(&carols).await, "blocking closes the open connection");
}

/// When the control route is gone (here: the receiver no longer trusts the
/// sender), the invite's own ticket still downloads on a fresh endpoint.
/// Blocking the sender drops its offer too.
#[tokio::test]
async fn receiving_falls_back_to_the_share_ticket() {
    let (alice, bob) = spawn_paired_nodes().await;
    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"fallback");
    let share = start_share_items(vec![file], SendOptions::default(), &None, None)
        .await
        .expect("share");
    let _served = alice.serve_share(&share);
    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 8)
        .await
        .expect("invite");
    wait_until("bob to get the invite", DEADLINE, || invited_ticket(&bob).is_some()).await;
    let ticket = invited_ticket(&bob).unwrap();
    assert!(bob.transfer_route(&ticket).await.is_some());

    bob.forget_paired_silently_for_tests(&alice.endpoint_id())
        .await
        .expect("forget alice");
    assert!(bob.transfer_route(&ticket).await.is_none(), "no longer trusted");

    let out = fixture.output_dir();
    let (_cancel, cancel_rx) = common::no_cancel();
    engine::download(
        ticket.clone(),
        ReceiveOptions {
            output_dir: Some(out.clone()),
            ..Default::default()
        },
        None,
        cancel_rx,
    )
    .await
    .expect("download with the share's own ticket");
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"fallback");

    // A Nearby offer is dropped when its sender is blocked.
    let carol = spawn_node("carol").await;
    carol.set_discoverability(Discoverability::Everyone).await;
    alice.inject_nearby_device_for_tests(&carol.endpoint_id()).await;
    assert!(alice
        .invite_nearby_device(&carol.endpoint_id(), &share.ticket, 1, 8)
        .await
        .expect("invite carol"));
    wait_until("carol to get the invite", DEADLINE, || invited_ticket(&carol).is_some()).await;
    assert!(carol.transfer_route(&ticket).await.is_some());
    carol
        .decline_nearby_invite(&alice.endpoint_id(), true)
        .await
        .expect("block alice");
    assert!(carol.transfer_route(&ticket).await.is_none(), "blocked sender");
}

/// If the control route fails (here: the sender stopped serving it there),
/// metadata and the download retry with the share's own ticket.
#[tokio::test]
async fn a_failed_control_route_retries_with_the_share_ticket() {
    let (alice, bob) = spawn_paired_nodes().await;
    let fixture = TestFixture::new();
    let file = fixture.create_file("a.txt", b"retried");
    let metadata = FileMetadata {
        file_name: "a.txt".into(),
        item_count: 1,
        size: 7,
        thumbnail: None,
        mime_type: None,
        items: None,
    };
    let share = start_share_items(vec![file], SendOptions::default(), &None, Some(metadata))
        .await
        .expect("share");
    let served = alice.serve_share(&share);
    alice
        .invite_paired_device(&bob.endpoint_id(), &share.ticket, 1, 7)
        .await
        .expect("invite");
    wait_until("bob to get the invite", DEADLINE, || invited_ticket(&bob).is_some()).await;
    let ticket = invited_ticket(&bob).unwrap();
    drop(served);
    let route = bob.transfer_route(&ticket).await.expect("offer still recorded");

    let fetched = engine::fetch_metadata_routed(
        ticket.clone(),
        ReceiveOptions::default(),
        Some(route.clone()),
    )
    .await
    .expect("metadata through the fallback");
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
        Some(route.clone()),
    )
    .await
    .expect("download through the fallback");
    assert_eq!(std::fs::read(out.join("a.txt")).unwrap(), b"retried");
    assert!(!route.0.is_closed(), "the node endpoint stays open");
}

/// A recipient of share A has no access once share B replaces it: its open
/// connection is closed and a new one is refused.
#[tokio::test]
async fn a_replaced_share_drops_its_recipients() {
    let (alice, bob) = spawn_paired_nodes().await;
    let alice_id = alice.endpoint_id();
    let fixture = TestFixture::new();
    let a = start_share_items(
        vec![fixture.create_file("a.txt", b"a")],
        SendOptions::default(),
        &None,
        None,
    )
    .await
    .expect("share a");
    let _served_a = alice.serve_share(&a);
    alice
        .invite_paired_device(&bob.endpoint_id(), &a.ticket, 1, 1)
        .await
        .expect("invite to a");
    let open = bob.dial_for_tests(&alice_id, engine::METADATA_ALPN).await.unwrap();
    assert!(!closed_403(&open).await, "a recipient of a stays connected");

    let b = start_share_items(
        vec![fixture.create_file("b.txt", b"b")],
        SendOptions::default(),
        &None,
        None,
    )
    .await
    .expect("share b");
    let _served_b = alice.serve_share(&b);
    assert!(closed_403(&open).await, "the open connection is closed");
    for alpn in [iroh_blobs::ALPN, engine::METADATA_ALPN] {
        assert!(
            refused(bob.dial_for_tests(&alice_id, alpn).await).await,
            "a's recipient reached b on {}",
            String::from_utf8_lossy(alpn)
        );
    }
}
