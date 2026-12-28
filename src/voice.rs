use crate::{game::Result, key};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD as B64, Engine};
use hmac::{Hmac, Mac};
use serde_json::{json, Value};
use sha2::Sha256;
use std::{
    env,
    sync::OnceLock,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const HEARTBEAT_TIMEOUT: Duration = Duration::from_secs(65);
const IDLE_TIMEOUT: Duration = Duration::from_secs(300);
const UNUSED_TIMEOUT: Duration = Duration::from_secs(35);

pub struct Voice {
    pub identity: String,
    unused_since: Option<Instant>,
    ping: Instant,
    activity: Instant,
}

fn config(k: &str) -> Result<String> {
    env::var(k)
        .ok()
        .filter(|s| !s.trim().is_empty())
        .ok_or("Máy chủ chưa cấu hình LiveKit Cloud.")
}

fn token(identity: &str, video: Value) -> Result<String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let data = json!({"iss":config("LIVEKIT_API_KEY")?, "sub":identity,
        "nbf":now-5, "exp":now+60, "video":video});
    let msg = format!(
        "{}.{}",
        B64.encode(br#"{"alg":"HS256","typ":"JWT"}"#),
        B64.encode(data.to_string())
    );
    let mut mac = Hmac::<Sha256>::new_from_slice(config("LIVEKIT_API_SECRET")?.as_bytes()).unwrap();
    mac.update(msg.as_bytes());
    Ok(format!(
        "{}.{}",
        msg,
        B64.encode(mac.finalize().into_bytes())
    ))
}

impl Voice {
    pub fn start(room: &str, avatar: usize, request: &Value) -> Result<(Self, Value)> {
        let url = config("LIVEKIT_URL")?;
        // A delayed removal must never evict a new connection in the same seat.
        let identity = format!("seat-{avatar}-{}", key());
        let jwt = token(
            &identity,
            json!({"roomJoin":true, "room":room,
            "canPublish":true, "canPublishSources":["microphone"],
            "canSubscribe":true, "canPublishData":false}),
        )?;
        let payload = json!({"voice":{"url":url, "token":jwt, "id":identity,
            "request":request.as_u64()}});
        let now = Instant::now();
        Ok((
            Self {
                identity,
                unused_since: Some(now),
                ping: now,
                activity: now,
            },
            payload,
        ))
    }

    pub fn heartbeat(&mut self, active: bool) {
        self.ping = Instant::now();
        if active {
            self.activity = self.ping;
        }
    }

    pub fn expired(&mut self, in_use: bool) -> bool {
        // Allow time for the first microphone permission prompt and listeners to join.
        if in_use {
            self.unused_since = None;
        } else {
            self.unused_since.get_or_insert_with(Instant::now);
        }
        self.ping.elapsed() >= HEARTBEAT_TIMEOUT
            || self.activity.elapsed() >= IDLE_TIMEOUT
            || self
                .unused_since
                .is_some_and(|t| t.elapsed() >= UNUSED_TIMEOUT)
    }

    pub fn remove(self, room: &str) {
        let room = room.to_owned();
        tokio::spawn(async move {
            if remove_participant(&room, &self.identity).await.is_err() {
                eprintln!("LiveKit: không thể ngắt phiên thoại sau 3 lần thử.");
            }
        });
    }
}

// Run outside the game lock. The admin grant never goes to a browser.
async fn remove_participant(room: &str, identity: &str) -> Result {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    let http = HTTP.get_or_init(reqwest::Client::new);
    let base = config("LIVEKIT_URL")?.replacen("ws", "http", 1);
    let url = format!(
        "{}/twirp/livekit.RoomService/RemoveParticipant",
        base.trim_end_matches('/')
    );
    let jwt = token("server", json!({"roomAdmin":true, "room":room}))?;
    for delay in [0, 1, 3] {
        tokio::time::sleep(Duration::from_secs(delay)).await;
        let response = http
            .post(&url)
            .timeout(Duration::from_secs(5))
            .bearer_auth(&jwt)
            .json(&json!({"room":room, "identity":identity}))
            .send()
            .await;
        if let Ok(r) = response {
            if r.status().is_success() || r.status() == reqwest::StatusCode::NOT_FOUND {
                return Ok(());
            }
        }
    }
    Err("LiveKit RemoveParticipant")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn idle_and_frozen_sessions_expire_independently() {
        let now = Instant::now();
        let mut v = Voice {
            identity: key(),
            unused_since: Some(now),
            ping: now,
            activity: now,
        };
        assert!(!v.expired(false));
        v.unused_since = Some(now - UNUSED_TIMEOUT);
        assert!(v.expired(false));
        assert!(!v.expired(true));
        v.activity -= IDLE_TIMEOUT;
        v.heartbeat(false);
        assert!(v.expired(true));
        v.heartbeat(true);
        assert!(!v.expired(true));
        v.ping -= HEARTBEAT_TIMEOUT;
        assert!(v.expired(true));
    }
}
