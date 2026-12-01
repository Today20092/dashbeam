//! The one send and the one receive a user can have in flight.
//!
//! Each slot is reserved through a guard. Dropping the guard frees the slot on
//! every exit path, including early `?` returns, so no caller resets it by hand.
//! Nothing here depends on Tauri.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};
use tokio::sync::oneshot;

/// Shared handle to the slots. Clones point at the same slots. Locking is
/// synchronous and never held across an await, so callers need no async lock.
#[derive(Clone, Default)]
pub struct Sessions {
    slots: Arc<Mutex<Slots>>,
}

#[derive(Default)]
struct Slots {
    sending: bool,
    receive: Option<ActiveReceive>,
    /// Hash and destination of the last receive that left a partial store behind.
    interrupted: Option<(String, PathBuf)>,
}

struct ActiveReceive {
    hash: Option<String>,
    cancel: Option<oneshot::Sender<()>>,
    /// Answers the receive's keep-both / replace question, once.
    conflict_choice: Option<oneshot::Sender<engine::ConflictPolicy>>,
}

impl Sessions {
    /// Fails fast on a poisoned lock: a panic mid-update leaves the slots in an
    /// unknown state, so guessing at them is worse than stopping.
    fn slots(&self) -> MutexGuard<'_, Slots> {
        self.slots.lock().expect("session slots lock poisoned")
    }

    /// Reserves the send slot for a share that is starting or running. Returns
    /// `None` while another send holds it.
    pub fn reserve_send(&self) -> Option<SendGuard> {
        let mut slots = self.slots();
        if slots.sending {
            return None;
        }
        slots.sending = true;
        Some(SendGuard {
            sessions: self.clone(),
        })
    }

    /// Whether a share is starting or running.
    pub fn is_sending(&self) -> bool {
        self.slots().sending
    }

    /// Reserves the receive slot. The returned receiver resolves once
    /// `cancel_receive` is called, which may happen before any download starts.
    pub fn reserve_receive(
        &self,
        hash: Option<String>,
    ) -> Option<(ReceiveGuard, oneshot::Receiver<()>)> {
        let mut slots = self.slots();
        if slots.receive.is_some() {
            return None;
        }
        let (cancel_tx, cancel_rx) = oneshot::channel();
        slots.receive = Some(ActiveReceive {
            hash,
            cancel: Some(cancel_tx),
            conflict_choice: None,
        });
        Some((
            ReceiveGuard {
                sessions: self.clone(),
            },
            cancel_rx,
        ))
    }

    /// Hash of the receive in flight. History checks it so a running download's
    /// partial store is never deleted.
    pub fn active_receive_hash(&self) -> Option<String> {
        self.slots()
            .receive
            .as_ref()
            .and_then(|active| active.hash.clone())
    }

    /// Opens the keep-both / replace question for the receive in flight. The
    /// receiver resolves once `choose_conflicts` answers it; `None` without a receive.
    pub fn arm_conflict_choice(&self) -> Option<oneshot::Receiver<engine::ConflictPolicy>> {
        let mut slots = self.slots();
        let active = slots.receive.as_mut()?;
        let (tx, rx) = oneshot::channel();
        active.conflict_choice = Some(tx);
        Some(rx)
    }

    /// Answers the open conflict question. Returns false when none is open.
    pub fn choose_conflicts(&self, policy: engine::ConflictPolicy) -> bool {
        let choice = self
            .slots()
            .receive
            .as_mut()
            .and_then(|active| active.conflict_choice.take());
        choice.is_some_and(|tx| tx.send(policy).is_ok())
    }

    /// Fires the cancel signal of the receive in flight. A no-op when no receive
    /// is reserved or it was already cancelled.
    pub fn cancel_receive(&self) {
        let cancel = self
            .slots()
            .receive
            .as_mut()
            .and_then(|active| active.cancel.take());
        if let Some(tx) = cancel {
            // The receiver is already gone only if the receive finished first.
            let _ = tx.send(());
        }
    }
}

/// Holds the send slot. Dropping it frees the slot.
pub struct SendGuard {
    sessions: Sessions,
}

impl Drop for SendGuard {
    fn drop(&mut self) {
        self.sessions.slots().sending = false;
    }
}

/// Holds the receive slot. Dropping it frees the slot.
pub struct ReceiveGuard {
    sessions: Sessions,
}

impl ReceiveGuard {
    /// The last interrupted receive, if its partial store is still tracked.
    pub fn interrupted(&self) -> Option<(String, PathBuf)> {
        self.sessions.slots().interrupted.clone()
    }

    /// Records (or with `None`, forgets) the receive that just stopped early.
    pub fn set_interrupted(&self, record: Option<(String, PathBuf)>) {
        self.sessions.slots().interrupted = record;
    }
}

impl Drop for ReceiveGuard {
    fn drop(&mut self) {
        self.sessions.slots().receive = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reserves the send slot, then fails with `?` before the guard is handed off.
    fn fail_while_holding_send(sessions: &Sessions) -> Result<(), String> {
        let _slot = sessions.reserve_send().ok_or("busy")?;
        Err("setup failed".to_string())
    }

    /// Reserves the receive slot, then fails with `?` before the download starts.
    fn fail_while_holding_receive(sessions: &Sessions) -> Result<(), String> {
        let (_guard, _cancel) = sessions
            .reserve_receive(Some("hash".to_string()))
            .ok_or("busy")?;
        Err("setup failed".to_string())
    }

    #[test]
    fn second_send_is_rejected_until_the_first_guard_drops() {
        let sessions = Sessions::default();
        let first = sessions.reserve_send().expect("first send reserves");
        assert!(sessions.is_sending());
        assert!(sessions.reserve_send().is_none());

        drop(first);
        assert!(!sessions.is_sending());
        assert!(sessions.reserve_send().is_some());
    }

    #[test]
    fn rejected_receive_leaves_the_interrupted_record_alone() {
        let sessions = Sessions::default();
        let (guard, _cancel) = sessions
            .reserve_receive(Some("active".to_string()))
            .expect("first receive reserves");
        guard.set_interrupted(Some(("old".to_string(), PathBuf::from("/old"))));

        assert!(sessions
            .reserve_receive(Some("second".to_string()))
            .is_none());
        assert_eq!(sessions.active_receive_hash().as_deref(), Some("active"));
        assert_eq!(
            guard.interrupted(),
            Some(("old".to_string(), PathBuf::from("/old")))
        );
    }

    #[tokio::test]
    async fn cancel_is_observed_while_setup_is_pending() {
        let sessions = Sessions::default();
        let (_guard, mut cancel) = sessions
            .reserve_receive(Some("hash".to_string()))
            .expect("receive reserves");

        sessions.cancel_receive();

        let setup = std::future::pending::<()>();
        let observed = tokio::select! {
            biased;
            _ = &mut cancel => true,
            _ = setup => false,
        };
        assert!(observed);
    }

    #[tokio::test]
    async fn a_conflict_answer_reaches_the_receive_once() {
        let sessions = Sessions::default();
        assert!(sessions.arm_conflict_choice().is_none(), "no receive, no question");
        let (_guard, _cancel) = sessions.reserve_receive(None).unwrap();
        let choice = sessions.arm_conflict_choice().unwrap();
        assert!(sessions.choose_conflicts(engine::ConflictPolicy::Replace));
        assert!(!sessions.choose_conflicts(engine::ConflictPolicy::KeepBoth));
        assert_eq!(choice.await.unwrap(), engine::ConflictPolicy::Replace);
    }

    #[test]
    fn cancel_without_a_receive_is_a_no_op() {
        let sessions = Sessions::default();
        sessions.cancel_receive();
        assert!(sessions.active_receive_hash().is_none());
    }

    #[test]
    fn send_slot_is_freed_after_an_early_error() {
        let sessions = Sessions::default();
        assert!(fail_while_holding_send(&sessions).is_err());
        assert!(sessions.reserve_send().is_some());
    }

    #[test]
    fn receive_slot_is_freed_after_an_early_error() {
        let sessions = Sessions::default();
        assert!(fail_while_holding_receive(&sessions).is_err());
        assert!(sessions.active_receive_hash().is_none());
        assert!(sessions.reserve_receive(None).is_some());
    }
}
