use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

mod npc_ai;

const MAX_CONNECTIONS: usize = 96;
const MAX_PLAYERS: usize = 32;
static ACTIVE_CONNECTIONS: AtomicUsize = AtomicUsize::new(0);
struct ConnectionGuard;
impl Drop for ConnectionGuard { fn drop(&mut self) { ACTIVE_CONNECTIONS.fetch_sub(1,Ordering::AcqRel); } }

const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

#[derive(Clone, Debug)]
struct PlayerState {
    id: u64,
    name: String,
    shirt: String,
    gender: String,
    x: f64,
    y: f64,
    z: f64,
    rot: f64,
    moving: bool,
    bike: bool,
    riding_on: u64,
    held: String,
    seated: bool,
    emote: String,
    chat: String,
    collected: u32,
}

impl PlayerState {
    fn to_json(&self) -> String {
        format!(
            "{{\"id\":{},\"name\":\"{}\",\"shirt\":\"{}\",\"gender\":\"{}\",\"x\":{:.3},\"y\":{:.3},\"z\":{:.3},\"rot\":{:.3},\"moving\":{},\"bike\":{},\"riding_on\":{},\"held\":\"{}\",\"seated\":{},\"emote\":\"{}\",\"chat\":\"{}\",\"collected\":{}}}",
            self.id,
            json_escape(&self.name),
            json_escape(&self.shirt),
            json_escape(&self.gender),
            self.x,
            self.y,
            self.z,
            self.rot,
            self.moving,
            self.bike,
            self.riding_on,
            json_escape(&self.held),
            self.seated,
            json_escape(&self.emote),
            json_escape(&self.chat),
            self.collected
        )
    }
}

struct ClientConn {
    stream: TcpStream,
    player: PlayerState,
}

struct WorldState {
    clients: HashMap<u64, ClientConn>,
    next_id: AtomicU64,
}

impl WorldState {
    fn new() -> Self {
        Self {
            clients: HashMap::new(),
            next_id: AtomicU64::new(1),
        }
    }
}

fn main() {
    let port = env::var("PORT").unwrap_or_else(|_| "8080".to_string());
    let static_dir = env::var("STATIC_DIR").unwrap_or_else(|_| "docs".to_string());
    let static_root = fs::canonicalize(&static_dir).unwrap_or_else(|_| PathBuf::from(&static_dir));
    let bind_host = env::var("BIND_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let addr = format!("{}:{}", bind_host, port);

    let listener = TcpListener::bind(&addr).expect("Failed to bind TCP listener");
    let world = Arc::new(Mutex::new(WorldState::new()));

    println!("============================================================");
    println!("  วันวานริมแม่กลอง · Ratchaburi 2014 (Rust Multiplayer Server)");
    println!("  Listening on  : http://127.0.0.1:{}", port);
    println!("  WebSocket URL : ws://127.0.0.1:{}/ws", port);
    println!("  Static root   : {}", static_root.display());
    println!("============================================================");

    for incoming in listener.incoming() {
        match incoming {
            Ok(mut stream) => {
                if ACTIVE_CONNECTIONS.fetch_add(1,Ordering::AcqRel) >= MAX_CONNECTIONS {
                    ACTIVE_CONNECTIONS.fetch_sub(1,Ordering::AcqRel);
                    let _=stream.set_write_timeout(Some(Duration::from_millis(500)));
                    send_http_response(&mut stream,"503 Service Unavailable","text/plain",b"Server busy. Please retry shortly.");
                    continue;
                }
                let world_ref = Arc::clone(&world);
                let root_ref = static_root.clone();
                thread::spawn(move || {
                    let _guard=ConnectionGuard;
                    handle_connection(stream, world_ref, root_ref);
                });
            }
            Err(err) => {
                eprintln!("[server] accept error: {}", err);
            }
        }
    }
}

fn handle_connection(mut stream: TcpStream, world: Arc<Mutex<WorldState>>, static_root: PathBuf) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let mut header_buf = Vec::with_capacity(2048);
    let mut chunk = [0u8; 1024];
    let header_deadline = std::time::Instant::now() + Duration::from_secs(15);

    loop {
        let Some(remaining) = header_deadline.checked_duration_since(std::time::Instant::now()) else { return; };
        let _ = stream.set_read_timeout(Some(remaining));
        match stream.read(&mut chunk) {
            Ok(0) => return,
            Ok(n) => {
                header_buf.extend_from_slice(&chunk[..n]);
                if header_buf.windows(4).any(|w| w == b"\r\n\r\n") || header_buf.len() > 16384 {
                    break;
                }
            }
            Err(_) => return,
        }
    }

    let Some(header_end) = header_buf.windows(4).position(|w| w == b"\r\n\r\n").map(|i| i + 4) else { return; };
    if header_end > 16384 {
        send_http_response(&mut stream, "431 Request Header Fields Too Large", "text/plain", b"Request headers too large");
        return;
    }
    let Ok(req_str) = std::str::from_utf8(&header_buf[..header_end]) else { return; };
    let mut lines = req_str.lines();
    let request_line = match lines.next() {
        Some(line) => line,
        None => return,
    };

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");
    let path_only = raw_target.split('?').next().unwrap_or("/");

    let mut headers = HashMap::new();
    let mut invalid_npc_header = false;
    for line in lines {
        if line.is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            if k.is_empty() || !k.bytes().all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_`|~".contains(&b)) {
                invalid_npc_header = true;
            }
            let name = k.trim().to_ascii_lowercase();
            if headers.insert(name.clone(), v.trim().to_string()).is_some()
                && matches!(name.as_str(), "host" | "origin" | "sec-fetch-site" | "content-length" | "content-type" | "transfer-encoding")
            {
                invalid_npc_header = true;
            }
        } else {
            invalid_npc_header = true;
        }
    }

    if path_only == "/npc-chat" {
        npc_ai::handle(&mut stream, method, &headers, invalid_npc_header, &header_buf[header_end..]);
        return;
    }

    if path_only == "/ws"
        && headers
            .get("upgrade")
            .map(|v| v.eq_ignore_ascii_case("websocket"))
            .unwrap_or(false)
    {
        if let Some(ws_key) = headers.get("sec-websocket-key") {
            let accept = compute_ws_accept(ws_key);
            let response = format!(
                "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
                accept
            );
            if stream.write_all(response.as_bytes()).is_ok() {
                let _ = stream.set_read_timeout(None);
                let _ = stream.set_nodelay(true);
                handle_websocket(stream, world);
            }
        }
        return;
    }

    if method != "GET" && method != "HEAD" {
        send_http_response(
            &mut stream,
            "405 Method Not Allowed",
            "text/plain; charset=utf-8",
            b"Method Not Allowed",
        );
        return;
    }

    if path_only == "/health" {
        let count = world.lock().map(|w| w.clients.len()).unwrap_or(0);
        let body = format!("{{\"status\":\"ok\",\"online\":{}}}", count);
        send_http_response(
            &mut stream,
            "200 OK",
            "application/json; charset=utf-8",
            body.as_bytes(),
        );
        return;
    }

    serve_static_file(&mut stream, &static_root, path_only, method == "HEAD");
}

fn serve_static_file(stream: &mut TcpStream, root: &Path, req_path: &str, head_only: bool) {
    let rel = if req_path == "/" {
        "index.html"
    } else {
        req_path.trim_start_matches('/')
    };

    let mut clean_path = PathBuf::from(root);
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => clean_path.push(part),
            Component::CurDir => {}
            _ => {
                send_http_response(
                    stream,
                    "403 Forbidden",
                    "text/plain; charset=utf-8",
                    b"Forbidden",
                );
                return;
            }
        }
    }

    if clean_path.is_dir() {
        clean_path.push("index.html");
    }

    match fs::read(&clean_path) {
        Ok(bytes) => {
            let mime = guess_mime(&clean_path);
            let header = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
                mime,
                bytes.len()
            );
            let _ = stream.write_all(header.as_bytes());
            if !head_only {
                let _ = stream.write_all(&bytes);
            }
        }
        Err(_) => {
            send_http_response(
                stream,
                "404 Not Found",
                "text/plain; charset=utf-8",
                b"Not Found",
            );
        }
    }
}

fn send_http_response(stream: &mut TcpStream, status: &str, content_type: &str, body: &[u8]) {
    let header = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        status,
        content_type,
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(body);
}

fn guess_mime(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        "glb" => "model/gltf-binary",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        _ => "application/octet-stream",
    }
}

fn handle_websocket(mut read_stream: TcpStream, world: Arc<Mutex<WorldState>>) {
    let write_stream = match read_stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    };

    let player_id = {
        let mut w = world.lock().unwrap();
        if w.clients.len() >= MAX_PLAYERS {
            let mut out=write_stream;
            let payload=[0x03,0xf5]; // WS close status 1013: Try Again Later.
            let _=send_ws_frame(&mut out,0x8,&payload);
            return;
        }
        let id = w.next_id.fetch_add(1, Ordering::Relaxed);
        let spawn_angle = (id as f64) * 1.4;
        let player = PlayerState {
            id,
            name: format!("เด็กเมืองโอ่ง #{}", id),
            shirt: "#f4f0e6".to_string(),
            gender: "male".to_string(),
            x: spawn_angle.cos() * 3.2,
            y: 0.0,
            z: 6.5 + spawn_angle.sin() * 2.4,
            rot: 0.0,
            moving: false,
            bike: false,
            riding_on: 0,
            held: String::new(),
            seated: false,
            emote: String::new(),
            chat: String::new(),
            collected: 0,
        };

        let existing: Vec<String> = w.clients.values().map(|c| c.player.to_json()).collect();
        let welcome_msg = format!(
            "{{\"type\":\"welcome\",\"id\":{},\"self\":{},\"players\":[{}],\"serverTime\":{}}}",
            id,
            player.to_json(),
            existing.join(","),
            unix_ms()
        );

        let mut ws_out = write_stream;
        let _ = send_ws_text(&mut ws_out, &welcome_msg);

        let join_msg = format!("{{\"type\":\"player_join\",\"player\":{}}}", player.to_json());
        for (_, client) in w.clients.iter_mut() {
            let _ = send_ws_text(&mut client.stream, &join_msg);
        }

        w.clients.insert(
            id,
            ClientConn {
                stream: ws_out,
                player,
            },
        );
        println!(
            "[ws] player #{} connected (online: {})",
            id,
            w.clients.len()
        );
        id
    };

    let mut rate_window=Instant::now();
    let mut messages=0u16;
    loop {
        match read_ws_frame(&mut read_stream) {
            Ok(Some((opcode, payload))) => match opcode {
                0x1 => {
                    if rate_window.elapsed()>=Duration::from_secs(1) {rate_window=Instant::now();messages=0;}
                    messages+=1;
                    if messages>60 {break;}
                    if messages>35 {continue;}
                    if let Ok(text) = String::from_utf8(payload) {
                        process_client_message(player_id, &text, &world);
                    }
                }
                0x8 => break, // Close
                0x9 => {
                    // Ping -> Pong
                    if let Ok(mut w) = world.lock() {
                        if let Some(c) = w.clients.get_mut(&player_id) {
                            let _ = send_ws_frame(&mut c.stream, 0xA, &payload);
                        }
                    }
                }
                _ => {}
            },
            Ok(None) => continue,
            Err(_) => break,
        }
    }

    // Cleanup on disconnect
    if let Ok(mut w) = world.lock() {
        w.clients.remove(&player_id);
        let leave_msg = format!("{{\"type\":\"player_leave\",\"id\":{}}}", player_id);
        for (_, client) in w.clients.iter_mut() {
            let _ = send_ws_text(&mut client.stream, &leave_msg);
        }
        println!(
            "[ws] player #{} disconnected (online: {})",
            player_id,
            w.clients.len()
        );
    }
}

fn process_client_message(player_id: u64, msg: &str, world: &Arc<Mutex<WorldState>>) {
    let msg_type = extract_json_string(msg, "type").unwrap_or_default();
    if msg_type != "state" && msg_type != "join" && msg_type != "emote" && msg_type != "chat" {
        return;
    }

    let mut w = match world.lock() {
        Ok(lock) => lock,
        Err(_) => return,
    };

    let updated_json = {
        let client = match w.clients.get_mut(&player_id) {
            Some(c) => c,
            None => return,
        };

        if let Some(name) = extract_json_string(msg, "name") {
            let trimmed: String = name.trim().chars().take(18).collect();
            if !trimmed.is_empty() {
                client.player.name = trimmed;
            }
        }
        if let Some(shirt) = extract_json_string(msg, "shirt") {
            let trimmed: String = shirt.trim().chars().take(16).collect();
            if trimmed.starts_with('#') {
                client.player.shirt = trimmed;
            }
        }
        if let Some(gender) = extract_json_string(msg, "gender") {
            if gender == "male" || gender == "female" {
                client.player.gender = gender;
            }
        }
        if let Some(x) = extract_json_f64(msg, "x") {
            client.player.x = x.clamp(-1500.0, 1500.0);
        }
        if let Some(y) = extract_json_f64(msg, "y") {
            client.player.y = y.clamp(-2.0, 15.0);
        }
        if let Some(z) = extract_json_f64(msg, "z") {
            client.player.z = z.clamp(-1500.0, 1500.0);
        }
        if let Some(rot) = extract_json_f64(msg, "rot") {
            client.player.rot = rot;
        }
        if let Some(moving) = extract_json_bool(msg, "moving") {
            client.player.moving = moving;
        }
        if let Some(bike) = extract_json_bool(msg, "bike") {
            client.player.bike = bike;
        }
        if let Some(riding_on) = extract_json_f64(msg, "riding_on") {
            client.player.riding_on = riding_on.max(0.0) as u64;
        }
        if let Some(held) = extract_json_string(msg, "held") {
            client.player.held = held.chars().take(16).collect();
        }
        if let Some(seated) = extract_json_bool(msg, "seated") {
            client.player.seated = seated;
        }
        if let Some(collected) = extract_json_f64(msg, "collected") {
            client.player.collected = collected.clamp(0.0, 99.0) as u32;
        }
        if let Some(emote) = extract_json_string(msg, "emote") {
            client.player.emote = emote.chars().take(16).collect();
        }
        if let Some(chat) = extract_json_string(msg, "chat") {
            client.player.chat = chat.trim().chars().take(48).collect();
        }

        client.player.to_json()
    };

    let broadcast = format!(
        "{{\"type\":\"player_state\",\"player\":{}}}",
        updated_json
    );
    for (&other_id, other_client) in w.clients.iter_mut() {
        if other_id != player_id {
            let _ = send_ws_text(&mut other_client.stream, &broadcast);
        }
    }
}

fn read_ws_frame(stream: &mut TcpStream) -> std::io::Result<Option<(u8, Vec<u8>)>> {
    let mut head = [0u8; 2];
    stream.read_exact(&mut head)?;

    let opcode = head[0] & 0x0F;
    let masked = (head[1] & 0x80) != 0;
    let mut payload_len = (head[1] & 0x7F) as usize;

    if payload_len == 126 {
        let mut ext = [0u8; 2];
        stream.read_exact(&mut ext)?;
        payload_len = u16::from_be_bytes(ext) as usize;
    } else if payload_len == 127 {
        let mut ext = [0u8; 8];
        stream.read_exact(&mut ext)?;
        payload_len = u64::from_be_bytes(ext) as usize;
    }

    if !masked || payload_len > 65536 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "Frame too large",
        ));
    }

    let mut mask_key = [0u8; 4];
    if masked {
        stream.read_exact(&mut mask_key)?;
    }

    let mut payload = vec![0u8; payload_len];
    if payload_len > 0 {
        stream.read_exact(&mut payload)?;
        if masked {
            for (i, byte) in payload.iter_mut().enumerate() {
                *byte ^= mask_key[i % 4];
            }
        }
    }

    Ok(Some((opcode, payload)))
}

fn send_ws_text(stream: &mut TcpStream, text: &str) -> std::io::Result<()> {
    send_ws_frame(stream, 0x1, text.as_bytes())
}

fn send_ws_frame(stream: &mut TcpStream, opcode: u8, payload: &[u8]) -> std::io::Result<()> {
    let mut frame = Vec::with_capacity(payload.len() + 10);
    frame.push(0x80 | (opcode & 0x0F));
    let len = payload.len();
    if len <= 125 {
        frame.push(len as u8);
    } else if len <= 65535 {
        frame.push(126);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(127);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(payload);
    stream.write_all(&frame)
}

fn compute_ws_accept(key: &str) -> String {
    let mut combined = String::with_capacity(key.len() + WS_GUID.len());
    combined.push_str(key.trim());
    combined.push_str(WS_GUID);
    let digest = sha1(combined.as_bytes());
    base64_encode(&digest)
}

fn sha1(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x67452301;
    let mut h1: u32 = 0xEFCDAB89;
    let mut h2: u32 = 0x98BADCFE;
    let mut h3: u32 = 0x10325476;
    let mut h4: u32 = 0xC3D2E1F0;

    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 80];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }

        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for i in 0..80 {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A827999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1BBCDCu32),
                _ => (b ^ c ^ d, 0xCA62C1D6u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }

        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

fn find_json_value_start<'a>(json: &'a str, key: &str) -> Option<&'a str> {
    let pattern = format!("\"{}\"", key);
    let idx = json.find(&pattern)?;
    let rest = &json[idx + pattern.len()..];
    let colon = rest.find(':')?;
    Some(rest[colon + 1..].trim_start())
}

fn extract_json_string(json: &str, key: &str) -> Option<String> {
    let val = find_json_value_start(json, key)?;
    if !val.starts_with('"') {
        return None;
    }
    let mut out = String::new();
    let mut chars = val[1..].chars();
    while let Some(c) = chars.next() {
        match c {
            '\\' => {
                if let Some(esc) = chars.next() {
                    match esc {
                        '"' => out.push('"'),
                        '\\' => out.push('\\'),
                        'n' => out.push('\n'),
                        't' => out.push('\t'),
                        'u' => {
                            let hex: String = chars.by_ref().take(4).collect();
                            if let Ok(code) = u32::from_str_radix(&hex, 16) {
                                if let Some(ch) = char::from_u32(code) {
                                    out.push(ch);
                                }
                            }
                        }
                        other => out.push(other),
                    }
                }
            }
            '"' => return Some(out),
            other => out.push(other),
        }
    }
    None
}

fn extract_json_f64(json: &str, key: &str) -> Option<f64> {
    let val = find_json_value_start(json, key)?;
    let end = val
        .find(|c: char| !(c.is_ascii_digit() || c == '.' || c == '-' || c == '+' || c == 'e' || c == 'E'))
        .unwrap_or(val.len());
    val[..end].parse::<f64>().ok().filter(|n|n.is_finite())
}

fn extract_json_bool(json: &str, key: &str) -> Option<bool> {
    let val = find_json_value_start(json, key)?;
    if val.starts_with("true") {
        Some(true)
    } else if val.starts_with("false") {
        Some(false)
    } else {
        None
    }
}

fn unix_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
