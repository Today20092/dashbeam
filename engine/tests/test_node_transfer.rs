//! Shares served from the node's control endpoint (#20).
//!
//! These bind real endpoints, so run with `--test-threads=1`.

mod common;

use common::{spawn_node, spawn_paired_nodes, TestFixture};
use engine::{start_share_items, Discoverability, SendOptions};
use iroh::endpoint::{Connection, ConnectionError};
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
