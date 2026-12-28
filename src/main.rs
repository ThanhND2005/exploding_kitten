mod game;
mod voice;
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        State,
    },
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::get,
    Router,
};
use futures_util::{SinkExt, StreamExt};
use game::{num, Game, Result};
use rand::Rng;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    env,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::mpsc::{self, Sender};
#[cfg(not(feature = "portable"))]
use tower_http::services::ServeDir;
type Id = u64;
type Shared = Arc<Mutex<Hub>>;
#[derive(Default)]
struct Hub {
    rooms: HashMap<String, Room>,
    clients: HashMap<Id, Client>,
    world: Vec<Value>,
}
struct Client {
    tx: Sender<Value>,
    name: String,
    code: String,
}
struct Member {
    id: Id,
    secret: String,
    name: String,
    avatar: usize,
    bot: bool,
    mic: bool,
    voice: Option<voice::Voice>,
    ready: bool,
    offline: Option<Instant>,
}
struct Room {
    players: Vec<Member>,
    chat: Vec<Value>,
    sets: [bool; 3],
    cap: usize,
    game: Option<Game>,
    key: String,
    public: bool,
}
fn key() -> String {
    format!("{:032x}", rand::random::<u128>())
}
fn clean(v: &Value, n: usize) -> Result<String> {
    let s: String = v
        .as_str()
        .unwrap_or("")
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(n)
        .collect();
    if s.is_empty() {
        Err("Không được để trống.")
    } else {
        Ok(s)
    }
}
fn line(log: &mut Vec<Value>, name: &str, avatar: usize, v: &Value) -> Result {
    log.push(json!({"name":name,"avatar":avatar,"text":clean(&v["text"],200)?}));
    if log.len() > 50 {
        log.remove(0);
    }
    Ok(())
}
impl Member {
    fn stop_voice(&mut self, room: &str) {
        self.mic = false;
        if let Some(voice) = self.voice.take() {
            voice.remove(room);
        }
    }
}
impl Room {
    fn can_talk(&self) -> bool {
        self.players
            .iter()
            .filter(|p| !p.bot && p.offline.is_none())
            .count()
            >= 2
    }
    fn host(&self) -> usize {
        self.players
            .iter()
            .position(|p| !p.bot && p.offline.is_none())
            .unwrap_or(0)
    }
    fn open(&self) -> bool {
        self.game.is_none() && self.players.len() < self.cap
    }
    fn add(&mut self, id: Id, name: String, bot: bool) {
        let avatar = (0..10)
            .find(|i| self.players.iter().all(|p| p.avatar != *i))
            .unwrap_or(0);
        self.players.push(Member {
            id,
            name,
            avatar,
            bot,
            secret: key(),
            mic: false,
            voice: None,
            ready: bot,
            offline: None,
        })
    }
    fn leave(&mut self, i: usize) {
        self.players[i].stop_voice(&self.key);
        if self.game.as_ref().is_some_and(|g| !g.done()) {
            let p = &mut self.players[i];
            p.bot = true;
            p.secret.clear();
            p.offline = None;
            p.name.push_str(" · Máy")
        } else {
            if self.game.is_some() {
                self.reset()
            }
            self.players.remove(i);
        }
    }
    fn reset(&mut self) {
        self.game = None;
        for p in &mut self.players {
            p.ready = p.bot
        }
    }
    fn update(&mut self, i: usize, op: &str, v: &Value) -> Result {
        let host = i == self.host();
        if op == "mic" {
            self.players[i].mic = v["on"] == true && self.players[i].voice.is_some();
            return Ok(());
        }
        if let Some(g) = &mut self.game {
            if op == "reset" && g.done() && host {
                self.reset();
                return Ok(());
            }
            if g.deadline <= Instant::now() {
                return Err("Đã hết thời gian.");
            }
            return g.act(i, v);
        }
        let n = self.players.len();
        match op {
            "ready" => self.players[i].ready = v["on"] == true,
            "config" if host => {
                let cap = num(&v["cap"])?;
                if !(2..=10).contains(&cap) || cap < n {
                    return Err("Sức chứa từ 2 đến 10 và phải đủ chỗ cho cả phòng.");
                }
                self.sets = serde_json::from_value(v["sets"].clone())
                    .map_err(|_| "Bộ bài không hợp lệ.")?;
                self.cap = cap;
                for p in &mut self.players {
                    p.ready = p.bot
                }
            }
            "bot" if host && self.open() => self.add(rand::random(), format!("Mèo máy {n}"), true),
            "remove" if host => {
                let j = num(&v["value"])?;
                if self.players.get(j).is_some_and(|p| p.bot) {
                    self.players.remove(j);
                }
            }
            "start" if host => {
                if n < 2
                    || self
                        .players
                        .iter()
                        .enumerate()
                        .any(|(j, p)| j != i && (!p.ready || p.offline.is_some()))
                {
                    return Err("Cần ít nhất hai người và mọi khách đều sẵn sàng.");
                }
                self.game = Some(Game::new(n, self.sets))
            }
            _ => return Err("Chỉ chủ phòng mới có thể làm việc này."),
        }
        Ok(())
    }
}
impl Hub {
    fn send(&self, id: Id, v: Value) {
        if let Some(c) = self.clients.get(&id) {
            let _ = c.tx.try_send(v);
        }
    }
    fn broadcast(&self, code: &str) {
        if let Some(r) = self.rooms.get(code) {
            let players:Vec<_>=r.players.iter().map(|p|json!({"name":p.name,"avatar":p.avatar,"mic":p.mic,"ready":p.ready,"bot":p.bot,"offline":p.offline.is_some()})).collect();
            for (i, p) in r.players.iter().enumerate() {
                if !p.bot && p.offline.is_none() {
                    self.send(p.id,json!({"room":{"code":code,"host":r.host(),"me":i,"secret":p.secret,"players":players,"chat":r.chat,"cap":r.cap,"sets":r.sets,"game":r.game.as_ref().map(|g|g.view(i))}}))
                }
            }
        }
    }
    fn home(&self, id: Id) {
        self.send(id, json!({"home":true,"chat":self.world}))
    }
    fn housekeep(&mut self) {
        let mut publish = vec![];
        let mut ended = vec![];
        self.rooms.retain(|code, r| {
            let mut dirty = false;
            let can_talk = r.can_talk();
            let in_use = r.players.iter().any(|p| p.mic)
                && r.players.iter().filter(|p| p.voice.is_some()).count() >= 2;
            for p in &mut r.players {
                if let Some(voice) = &mut p.voice {
                    if !can_talk || voice.expired(in_use) {
                        ended.push((p.id, json!({"voiceEnded":voice.identity})));
                        dirty |= p.mic;
                        p.stop_voice(&r.key);
                    }
                }
            }
            for i in (0..r.players.len()).rev() {
                if r.players[i]
                    .offline
                    .is_some_and(|ts| ts.elapsed() > Duration::from_secs(60))
                {
                    r.leave(i);
                    dirty = true
                }
            }
            if r.players.iter().all(|p| p.bot) {
                return false;
            }
            if let Some(g) = &mut r.game {
                dirty |= g.tick(&r.players.iter().map(|p| p.bot).collect::<Vec<_>>())
            }
            if dirty {
                publish.push(code.clone())
            }
            true
        });
        for (id, event) in ended {
            self.send(id, event);
        }
        for code in publish {
            self.broadcast(&code)
        }
    }
    fn handle(&mut self, id: Id, v: Value) -> Result {
        let op = v["op"].as_str().unwrap_or("");
        let c = self.clients.get_mut(&id).ok_or("Phiên đã hết hạn.")?;
        let mut code = c.code.clone();
        if op == "hello" || op == "name" {
            c.name = clean(&v["name"], 20)?;
        }
        if code.is_empty() {
            match op {
                "hello" => {
                    let saved = v["code"].as_str().unwrap_or("");
                    if let Some(r) = self.rooms.get_mut(saved) {
                        if let Some(p) = r
                            .players
                            .iter_mut()
                            .find(|p| !p.bot && p.offline.is_some() && v["secret"] == p.secret)
                        {
                            p.id = id;
                            p.offline = None;
                            p.name = c.name.clone();
                            c.code = saved.into();
                            self.broadcast(saved);
                            return Ok(());
                        }
                    }
                    self.home(id);
                    return Ok(());
                }
                "name" => return Ok(()),
                "chat" => {
                    line(&mut self.world, &c.name, (id % 10) as usize, &v)?;
                    for (&uid, user) in &self.clients {
                        if user.code.is_empty() {
                            self.home(uid)
                        }
                    }
                    return Ok(());
                }
                "create" | "join" | "quick" => {
                    if op == "join" {
                        code = clean(&v["code"], 4)?
                    }
                    if op == "quick" {
                        if let Some((k, _)) = self.rooms.iter().find(|(_, r)| r.public && r.open())
                        {
                            code = k.clone()
                        }
                    }
                    if code.is_empty() {
                        if self.rooms.len() >= 8900 {
                            return Err("Máy chủ đã đầy phòng.");
                        }
                        loop {
                            code = rand::thread_rng().gen_range(1000..10000).to_string();
                            if !self.rooms.contains_key(&code) {
                                break;
                            }
                        }
                        self.rooms.insert(
                            code.clone(),
                            Room {
                                players: vec![],
                                chat: vec![],
                                sets: [true, true, true],
                                cap: 10,
                                game: None,
                                key: key(),
                                public: op == "quick",
                            },
                        );
                    }
                    let r = self
                        .rooms
                        .get_mut(&code)
                        .ok_or("Không tìm thấy mã phòng.")?;
                    if !r.open() {
                        return Err("Phòng đã đầy hoặc đang chơi.");
                    }
                    c.code = code.clone();
                    r.add(id, c.name.clone(), false);
                }
                _ => return Err("Hãy vào phòng trước."),
            }
        } else {
            let r = self.rooms.get_mut(&code).ok_or("Phòng đã đóng.")?;
            let i = r
                .players
                .iter()
                .position(|p| p.id == id && !p.bot)
                .ok_or("Đã rời phòng.")?;
            match op {
                "name" => r.players[i].name = c.name.clone(),
                "chat" => line(&mut r.chat, &c.name, r.players[i].avatar, &v)?,
                "voice" => {
                    let payload = if !r.can_talk() {
                        json!({"voiceError":"Cần ít nhất hai người trực tuyến để trò chuyện."})
                    } else if r.players[i].voice.is_some() {
                        json!({"voiceError":"Phiên thoại đang mở."})
                    } else {
                        match voice::Voice::start(&r.key, r.players[i].avatar, &v["request"]) {
                            Ok((voice, payload)) => {
                                r.players[i].voice = Some(voice);
                                payload
                            }
                            Err(message) => json!({"voiceError":message}),
                        }
                    };
                    self.send(id, payload);
                    return Ok(());
                }
                "voicePing" => {
                    if let Some(voice) = &mut r.players[i].voice {
                        voice.heartbeat(v["active"] == true);
                    }
                    return Ok(());
                }
                "voiceStop" => {
                    let changed = r.players[i].mic;
                    r.players[i].stop_voice(&r.key);
                    if !changed {
                        return Ok(());
                    }
                }
                "leave" => {
                    r.leave(i);
                    c.code.clear();
                    if r.players.iter().all(|p| p.bot) {
                        self.rooms.remove(&code);
                    }
                    self.home(id)
                }
                _ => r.update(i, op, &v)?,
            }
        }
        self.broadcast(&code);
        Ok(())
    }
}
async fn socket(ws: WebSocket, hub: Shared) {
    let (mut sink, mut stream) = ws.split();
    let (tx, mut rx) = mpsc::channel::<Value>(64);
    let id = rand::random();
    hub.lock().unwrap().clients.insert(
        id,
        Client {
            tx,
            name: "Mèo".into(),
            code: String::new(),
        },
    );
    let mut ping = tokio::time::interval(Duration::from_secs(20));
    let mut last = Instant::now();
    let mut window = Instant::now();
    let mut count = 0;
    loop {
        tokio::select! {
        _=ping.tick()=>{if last.elapsed()>Duration::from_secs(55)||sink.send(Message::Ping(Default::default())).await.is_err(){break}},
        Some(v)=rx.recv()=>if sink.send(Message::Text(v.to_string().into())).await.is_err(){break},
        msg=stream.next()=>{
        let Some(Ok(msg))=msg else{break};last=Instant::now();
        match msg{
        Message::Text(t)=>{
        if window.elapsed()>=Duration::from_secs(1){count=0;window=Instant::now()}
        count+=1;if count>25{continue}
        if let Ok(v)=serde_json::from_str(&t){
        let mut h=hub.lock().unwrap();if let Err(e)=h.handle(id,v){h.send(id,json!({"error":e}))}
        }
        },Message::Close(_)=>break,_=>()
        }
        }
        }
    }
    let mut h = hub.lock().unwrap();
    if let Some(c) = h.clients.remove(&id) {
        if let Some(r) = h.rooms.get_mut(&c.code) {
            if let Some(p) = r.players.iter_mut().find(|p| p.id == id && !p.bot) {
                p.offline = Some(Instant::now());
                p.stop_voice(&r.key);
                p.ready = false
            }
            h.broadcast(&c.code)
        }
    }
}
async fn upgrade(
    State(h): State<Shared>,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> impl IntoResponse {
    if let Ok(origins) = env::var("ALLOWED_ORIGINS") {
        let origin = headers
            .get("origin")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        if !origins
            .split(',')
            .any(|s| !s.trim().is_empty() && s.trim() == origin)
        {
            return StatusCode::FORBIDDEN.into_response();
        }
    }
    ws.max_message_size(4096)
        .max_frame_size(4096)
        .on_upgrade(move |s| socket(s, h))
}
#[cfg(feature = "portable")]
async fn embedded(uri: axum::http::Uri) -> axum::response::Response {
    let path = match uri.path() {
        "/" => "/index.html",
        path => path,
    };
    let (mime, bytes): (&str, &'static [u8]) = include!(concat!(env!("OUT_DIR"), "/assets.rs"));
    ([(axum::http::header::CONTENT_TYPE, mime)], bytes).into_response()
}

#[tokio::main]
async fn main() {
    #[cfg(not(feature = "portable"))]
    dotenvy::dotenv().ok();
    #[cfg(feature = "portable")]
    if let Ok(exe) = env::current_exe() {
        dotenvy::from_path(exe.with_file_name(".env")).ok();
    }
    let hub = Shared::default();
    let worker = hub.clone();
    tokio::spawn(async move {
        let mut clock = tokio::time::interval(Duration::from_millis(150));
        loop {
            clock.tick().await;
            worker.lock().unwrap().housekeep()
        }
    });
    let app = Router::new()
        .route("/health", get(|| async { "ok" }))
        .route("/ws", get(upgrade));
    #[cfg(not(feature = "portable"))]
    let app = app.fallback_service(ServeDir::new("dist"));
    #[cfg(feature = "portable")]
    let app = app.fallback(get(embedded));
    let app = app.with_state(hub);
    let port = env::var("PORT").unwrap_or_else(|_| "8080".into());
    #[cfg(not(feature = "portable"))]
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}"))
        .await
        .unwrap();
    #[cfg(feature = "portable")]
    let listener = {
        let addr = ("127.0.0.1", port.parse::<u16>().unwrap_or(8080));
        let socket = match tokio::net::TcpListener::bind(addr).await {
            Ok(socket) => socket,
            Err(_) => tokio::net::TcpListener::bind(("127.0.0.1", 0))
                .await
                .unwrap(),
        };
        let url = format!("http://{}/", socket.local_addr().unwrap());
        println!("Mèo Nổ\n\nMở game tại {url}\nGiữ cửa sổ này khi chơi. Nhấn Ctrl+C để dừng game.");
        #[cfg(windows)]
        if !env::args_os().any(|arg| arg == "--no-browser") {
            let _ = std::process::Command::new("explorer.exe").arg(url).spawn();
        }
        socket
    };
    #[cfg(not(feature = "portable"))]
    println!("http://localhost:{port}");
    axum::serve(listener, app).await.unwrap();
}
