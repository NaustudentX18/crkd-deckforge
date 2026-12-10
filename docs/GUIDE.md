# CRKD DeckForge — User Guide & Troubleshooting

## 1. First run

1. Switch to **Desktop Mode** the first time (Gaming Mode works too, but the terminal is easier).
2. `cd ~/crkd-deckforge && ./install.sh`
3. Open `http://127.0.0.1:8765` in the browser (Desktop Mode) or Steam's built-in browser (Gaming Mode).
4. Plug in the CRKD Blueberry Burst Pro — 2.4 GHz dongle, USB-C cable, or Bluetooth.
5. Dashboard should show a purple **CRKD detected** badge.

## 2. Choosing Mode Dial & Platform Slider

| Goal | Slider | Mode Dial |
|---|---|---|
| Clone Hero / YARG / Stage Tour gamepad input | **PC** | **1** |
| Game ignores the guitar (Stage Tour menu, Fortnite Festival) | **PC** | **9** (KeyJam) |
| Switch console | NS | 3/4 |
| Android | AN | 5/6 |
| Legacy PS | PS | 7/8 |

Rule of thumb on Deck: **start with Mode 1; if nothing responds in a game, Mode 9.**
The in-app Mode Guide button shows this with pictures.

## 3. Writing a Steam Input profile

1. **Steam VDF Mapper** tab → choose game (Stage Tour `4452700` is pre-highlighted when installed;
   non-Steam shortcuts are listed too).
2. Choose profile → **⚡ Write .vdf to Steam**. The profile is written to the canonical
   location Gaming Mode reads first — `~/.local/share/Steam/steamapps/common/Steam
   Controller Configs/<USER_ID>/config/<APP_ID>/` — plus the legacy per-user
   `config/controller_bases/` path, and the template reference in
   `~/.local/share/Steam/userdata/<USER_ID>/config/localconfig.vdf` is synchronized
   (timestamped `.bak` backups, atomic writes).
3. In Gaming Mode, reconnect the controller (flip the Mode Dial or replug the dongle).
   `controller_config` files are read on controller connect; Steam will not hot-swap them mid-session.
4. To undo: backups live next to each written file as `.vdf-<timestamp>.bak` — copy the
   newest one back over the `.vdf`. The mapper's "Timestamped backups" panel lists them.

## 4. Decky plugin

If you accepted the Decky link prompt in `install.sh`, the plugin appears in Decky.
Open the `...` Quick Access Menu during a game → **CRKD DeckForge** → switch profiles with one tap.
It talks to the same backend service (stdlib-only Python shim — no venv imports), so the
systemd user unit must be running (`systemctl --user status crkd-deckforge`). The backend
port is discovered automatically: `$DECKFORGE_BACKEND` / `$DECKFORGE_PORT` env, then
`~/.local/share/crkd-deckforge/backend_port.json` (written by the installer and the backend
at startup), then a live probe of 8765 → 8766.

## Troubleshooting

**No devices listed**
- `ls /dev/input/event*` — if empty, the dongle isn't enumerating; try a USB-C port or BT pair.
- On SteamOS: `ujust pacman-install libevdev python-evdev pyudev` then `sudo udevadm control --reload-rules && sudo udevadm trigger`.

**Device detected but no live input**
- `python-evdev` missing → the tester shows `evdev: false`. Install it (above) or use
  `DECKFORGE_NO_EVADEV=1` to accept the `/proc` fallback (no live stream, badges still work).
- Permission denied on `/dev/input/event*` → run the udev fix card's command with sudo, then
  unplug/replug.

**Steam Input ignores the written .vdf**
- Confirm you wrote into the *right* userdata dir: `~/.local/share/Steam/userdata/<your-steamid>/config/localconfig.vdf`
  references the profile, and the `.vdf` itself lives in `~/.local/share/Steam/steamapps/common/Steam
  Controller Configs/<USER_ID>/config/<APP_ID>/` (Gaming Mode reads that path first).
- Big Picture may still ask to pick a template once — choose "Load existing" / the DeckForge profile.
- Mode 9 KeyJam devices enumerate as keyboard+mouse; Steam Input treats them as keyboard templates.
  Use the `keyjam_mode9` profile for those.

**Port 8765 busy**
- `./install.sh` now auto-falls back to `8766` and records the port in
  `~/.local/share/crkd-deckforge/backend_port.json` (the Decky shim reads it).
  To force a specific port: `DECKFORGE_PORT=8799 ./install.sh`, or edit
  `~/.config/systemd/user/crkd-deckforge.service`.

**1000 Hz not reached**
- Bluetooth caps at ~125 Hz by design. Use the 2.4 GHz dongle (USB-C extension cable recommended
  to keep it off the charging port side) or wired USB-C.

## Service management

```bash
systemctl --user status crkd-deckforge
systemctl --user restart crkd-deckforge
journalctl --user -u crkd-deckforge -f
```
