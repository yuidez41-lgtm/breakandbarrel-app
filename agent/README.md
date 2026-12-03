# Barrel Agent

Small Windows helper (Rust, ~1.6 MB, no window) that runs on the cashier PC and lets the web app:
- print receipts straight to a USB/Bluetooth thermal printer (raw ESC/POS through the Windows spooler)
- open the cash drawer
- switch table lights on and off with each session (Tasmota, Shelly, or any URL-based relay)

It listens only on `127.0.0.1:9147` and requires a pairing token for everything except `/status`.

## Install
1. Install the thermal printer in Windows as normal.
2. Right-click `dist/install.ps1` > Run with PowerShell. It copies the agent to `%LOCALAPPDATA%\BarrelAgent`, starts it at every login, and copies the pairing token to the clipboard.
3. In the POS app: Settings > Barrel Agent. Paste the token, pick the printer, set paper width, and add a relay per table.

## Build
    cargo build --release        # target/release/barrel-agent.exe

## API (token in `x-agent-token`)
GET /status (open) · GET /printers · GET/PUT /config · POST /print {data: base64} · POST /drawer · POST /relay {table, on}

Config and a small log live next to the exe (`agent.json`, `agent.log`).
