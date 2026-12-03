// Barrel Agent: a small local helper for the cashier PC.
//  - prints raw ESC/POS bytes straight to a Windows printer (USB or Bluetooth)
//  - kicks the cash drawer
//  - switches table-light relays (Tasmota / Shelly / custom URL) on and off
// The web app talks to it on http://127.0.0.1:9147. Runs without a window.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod printing;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tiny_http::{Header, Method, Request, Response, Server};

const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
struct Relay {
    kind: String, // "tasmota" | "shelly" | "custom"
    host: String, // ip or hostname, e.g. 192.168.1.50
    channel: u32, // relay channel, 1-based (Tasmota Power1..), 0-based internally for Shelly
    on_url: String,
    off_url: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
struct Config {
    port: u16,
    token: String,
    printer: String,
    paper_cols: u32,
    open_drawer_on_cash: bool,
    relays: BTreeMap<String, Relay>, // key = table number
}

impl Default for Config {
    fn default() -> Self {
        Config {
            port: 9147,
            token: random_token(),
            printer: String::new(),
            paper_cols: 42,
            open_drawer_on_cash: true,
            relays: BTreeMap::new(),
        }
    }
}

fn random_token() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let mut x = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos() as u64 ^ 0x9E37_79B9_7F4A_7C15;
    let mut s = String::new();
    for _ in 0..4 {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        s.push_str(&format!("{:08x}", (x >> 16) as u32));
    }
    s
}

fn data_dir() -> PathBuf {
    let base = std::env::var("BARREL_AGENT_DIR")
        .map(PathBuf::from)
        .or_else(|_| std::env::current_exe().map(|p| p.parent().unwrap().to_path_buf()))
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = std::fs::create_dir_all(&base);
    base
}

fn config_path() -> PathBuf {
    data_dir().join("agent.json")
}

fn load_config() -> Config {
    match std::fs::read_to_string(config_path()) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_default(),
        Err(_) => {
            let c = Config::default();
            save_config(&c);
            c
        }
    }
}

fn save_config(c: &Config) {
    if let Ok(s) = serde_json::to_string_pretty(c) {
        let _ = std::fs::write(config_path(), s);
    }
}

fn log(msg: &str) {
    use std::io::Write;
    let path = data_dir().join("agent.log");
    // keep the log small: restart it past 512 KB
    if std::fs::metadata(&path).map(|m| m.len() > 512 * 1024).unwrap_or(false) {
        let _ = std::fs::remove_file(&path);
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let secs = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let _ = writeln!(f, "[{}] {}", secs, msg);
    }
}

fn relay_url(r: &Relay, on: bool) -> Option<String> {
    match r.kind.as_str() {
        "tasmota" if !r.host.is_empty() => {
            let ch = if r.channel == 0 { 1 } else { r.channel };
            Some(format!(
                "http://{}/cm?cmnd=Power{}%20{}",
                r.host,
                ch,
                if on { "On" } else { "Off" }
            ))
        }
        "shelly" if !r.host.is_empty() => Some(format!(
            "http://{}/relay/{}?turn={}",
            r.host,
            r.channel.saturating_sub(1),
            if on { "on" } else { "off" }
        )),
        "custom" => {
            let u = if on { &r.on_url } else { &r.off_url };
            if u.is_empty() { None } else { Some(u.clone()) }
        }
        _ => None,
    }
}

fn switch_relay(r: &Relay, on: bool) -> Result<(), String> {
    let url = relay_url(r, on).ok_or("relay is not configured")?;
    ureq::get(&url)
        .timeout(Duration::from_secs(3))
        .call()
        .map(|_| ())
        .map_err(|e| format!("relay did not answer: {e}"))
}

#[derive(Deserialize)]
struct PrintReq {
    data: String, // base64 ESC/POS bytes
    #[serde(default)]
    printer: String,
}
#[derive(Deserialize)]
struct RelayReq {
    table: String,
    on: bool,
}

fn json_response(code: u16, body: serde_json::Value, origin: &Option<String>) -> Response<std::io::Cursor<Vec<u8>>> {
    let mut r = Response::from_string(body.to_string()).with_status_code(code);
    r.add_header(Header::from_bytes("Content-Type", "application/json").unwrap());
    cors(&mut r, origin);
    r
}

fn cors(r: &mut Response<std::io::Cursor<Vec<u8>>>, origin: &Option<String>) {
    if let Some(o) = origin {
        r.add_header(Header::from_bytes("Access-Control-Allow-Origin", o.as_str()).unwrap());
        r.add_header(Header::from_bytes("Vary", "Origin").unwrap());
    }
    r.add_header(Header::from_bytes("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS").unwrap());
    r.add_header(Header::from_bytes("Access-Control-Allow-Headers", "content-type, x-agent-token").unwrap());
    // lets an https page reach this localhost helper (Chrome Private Network Access)
    r.add_header(Header::from_bytes("Access-Control-Allow-Private-Network", "true").unwrap());
    r.add_header(Header::from_bytes("Access-Control-Max-Age", "600").unwrap());
}

fn handle(mut req: Request, cfg: &Arc<Mutex<Config>>) {
    let origin = req
        .headers()
        .iter()
        .find(|h| h.field.equiv("Origin"))
        .map(|h| h.value.as_str().to_string());
    let token = req
        .headers()
        .iter()
        .find(|h| h.field.equiv("X-Agent-Token"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();
    let method = req.method().clone();
    let path = req.url().split('?').next().unwrap_or("/").to_string();

    if method == Method::Options {
        let mut r = Response::from_string("").with_status_code(204);
        cors(&mut r, &origin);
        let _ = req.respond(r);
        return;
    }

    let mut body = String::new();
    let _ = req.as_reader().take(2 * 1024 * 1024).read_to_string(&mut body);

    let (code, out) = route(&method, &path, &body, &token, cfg);
    let _ = req.respond(json_response(code, out, &origin));
}

fn route(method: &Method, path: &str, body: &str, token: &str, cfg: &Arc<Mutex<Config>>) -> (u16, serde_json::Value) {
    use serde_json::json;
    let c = cfg.lock().unwrap().clone();

    // open endpoint: lets the app discover the agent and check pairing without a secret
    if *method == Method::Get && path == "/status" {
        let paired = !token.is_empty() && token == c.token;
        return (
            200,
            json!({
                "ok": true, "name": "Barrel Agent", "version": VERSION, "paired": paired,
                "printer": c.printer, "printerReady": !c.printer.is_empty(),
                "relays": c.relays.len(),
            }),
        );
    }
    if token != c.token {
        return (401, json!({ "ok": false, "error": "wrong or missing pairing token" }));
    }

    match (method, path) {
        (Method::Get, "/printers") => (200, json!({ "ok": true, "printers": printing::list_printers() })),
        (Method::Get, "/config") => (200, json!({ "ok": true, "config": c })),
        (Method::Put, "/config") => match serde_json::from_str::<serde_json::Value>(body) {
            Ok(v) => {
                let mut cur = cfg.lock().unwrap();
                // token and port are only changed on disk, never over the wire
                if let Some(s) = v.get("printer").and_then(|x| x.as_str()) { cur.printer = s.to_string(); }
                if let Some(n) = v.get("paper_cols").and_then(|x| x.as_u64()) { cur.paper_cols = n.clamp(24, 64) as u32; }
                if let Some(b) = v.get("open_drawer_on_cash").and_then(|x| x.as_bool()) { cur.open_drawer_on_cash = b; }
                if let Some(rv) = v.get("relays") {
                    if let Ok(m) = serde_json::from_value::<BTreeMap<String, Relay>>(rv.clone()) { cur.relays = m; }
                }
                save_config(&cur);
                (200, json!({ "ok": true }))
            }
            Err(e) => (400, json!({ "ok": false, "error": e.to_string() })),
        },
        (Method::Post, "/print") => {
            let r: PrintReq = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(e) => return (400, json!({ "ok": false, "error": e.to_string() })),
            };
            let bytes = match base64::Engine::decode(&base64::engine::general_purpose::STANDARD, r.data) {
                Ok(b) => b,
                Err(_) => return (400, json!({ "ok": false, "error": "data is not base64" })),
            };
            let printer = if r.printer.is_empty() { c.printer.clone() } else { r.printer };
            if printer.is_empty() { return (409, json!({ "ok": false, "error": "no printer selected" })); }
            match printing::print_raw(&printer, &bytes) {
                Ok(()) => { log(&format!("printed {} bytes to {}", bytes.len(), printer)); (200, json!({ "ok": true })) }
                Err(e) => { log(&format!("print failed: {e}")); (502, json!({ "ok": false, "error": e })) }
            }
        }
        (Method::Post, "/drawer") => {
            if c.printer.is_empty() { return (409, json!({ "ok": false, "error": "no printer selected" })); }
            // ESC p 0 25 250: pulse drawer pin 2
            match printing::print_raw(&c.printer, &[0x1B, 0x70, 0x00, 0x19, 0xFA]) {
                Ok(()) => (200, json!({ "ok": true })),
                Err(e) => (502, json!({ "ok": false, "error": e })),
            }
        }
        (Method::Post, "/relay") => {
            let r: RelayReq = match serde_json::from_str(body) {
                Ok(r) => r,
                Err(e) => return (400, json!({ "ok": false, "error": e.to_string() })),
            };
            match c.relays.get(&r.table) {
                None => (404, json!({ "ok": false, "error": format!("no relay set for table {}", r.table) })),
                Some(relay) => match switch_relay(relay, r.on) {
                    Ok(()) => { log(&format!("table {} light {}", r.table, if r.on { "on" } else { "off" })); (200, json!({ "ok": true })) }
                    Err(e) => { log(&format!("table {} relay error: {e}", r.table)); (502, json!({ "ok": false, "error": e })) }
                },
            }
        }
        _ => (404, json!({ "ok": false, "error": "not found" })),
    }
}

fn main() {
    let cfg = Arc::new(Mutex::new(load_config()));
    let port = cfg.lock().unwrap().port;
    let server = match Server::http(("127.0.0.1", port)) {
        Ok(s) => s,
        Err(e) => {
            log(&format!("cannot listen on 127.0.0.1:{port}: {e} (is another Barrel Agent already running?)"));
            return;
        }
    };
    log(&format!("Barrel Agent {VERSION} listening on 127.0.0.1:{port}"));
    for req in server.incoming_requests() {
        let cfg = Arc::clone(&cfg);
        std::thread::spawn(move || handle(req, &cfg));
    }
}
