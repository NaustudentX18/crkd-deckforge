<p align="center">
  <img src="assets/logo-512.png" alt="CRKD DeckForge logo" width="180"/>
</p>

<h1 align="center">CRKD DeckForge</h1>

<p align="center">
  <b>Plug in the Blueberry Burst. Forge the perfect Steam Input profile. Play.</b><br>
  A web + Decky config hub for the <b>CRKD Gibson Les Paul Blueberry Burst Pro</b> on <b>Steam Deck OLED</b>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white"/>
  <img src="https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi"/>
  <img src="https://img.shields.io/badge/React_18-61DAFB?style=for-the-badge&logo=react&logoColor=black"/>
  <img src="https://img.shields.io/badge/Steam_Deck_OLED-15230B?style=for-the-badge&logo=steam&logoColor=white"/>
  <img src="https://img.shields.io/badge/tests-22%20passing-3ddc84?style=for-the-badge"/>
  <img src="https://img.shields.io/badge/license-MIT-green?style=for-the-badge"/>
</p>

---

## Why DeckForge?

Getting a guitar controller working on Steam Deck usually means hours of desktop-mode fiddling:
wrong Mode Dial position, `udev` permissions silently dropping the dongle, Steam Input ignoring
the device in Gaming Mode, and no way to know *why* any of it fails.

**CRKD DeckForge** removes all of that:

1. **Detects** the CRKD Blueberry Burst Pro across all three transports (1000 Hz 2.4 GHz dongle,
   wired USB-C, Bluetooth) and all nine Mode Dial positions — including the tricky
   **Mode 9 "KeyJam"** composite keyboard+mouse enumeration that Gaming Mode often needs as a fallback.
2. **Shows you live** — an interactive SVG schematic of the actual guitar lights up every fret,
   strum, whammy deflection, tilt sensor, stick and D-pad in real time over a WebSocket
   (<16 ms latency target, never `grab()`s the device so your game keeps input).
3. **Writes the Steam Input `.vdf` for you** — pick *Stage Tour* (AppID `4452700`), Clone Hero/YARG,
   or the KeyJam fallback, and DeckForge atomically writes a ready-made
   `controller_config` into Steam's active userdata directory, with timestamped `.bak` backups
   before every write.
4. **Switches profiles from the Quick Access Menu** in Gaming Mode via a Decky Loader plugin —
   no desktop mode, no touchscreen gymnastics mid-set.

Everything lives under `/home/deck/` — the SteamOS read-only root filesystem is never touched.

## Screenshots

| Dashboard | Live Tester |
|---|---|
| ![Dashboard](assets/screenshot-dashboard.png) | ![Live Tester](assets/screenshot-tester.png) |

| Steam VDF Mapper |
|---|
| ![Steam VDF Mapper](assets/screenshot-mapper.png) |

## Features

| Area | What you get |
|---|---|
| 🔍 **Detection** | `/api/devices` enumerates `/dev/input/event*` via `evdev`, enriches with `pyudev` USB descriptors, and falls back to parsing `/proc/bus/input/devices` so it works even before deps are installed. Live badge: *Mode 1 Gamepad* vs *Mode 9 KeyJam*, plus transport (dongle / wired / BT). |
| 🎸 **Live tester** | WebSocket `/ws/input` streams raw evdev events via non-blocking `asyncio` reads (never grabs the device); the Blueberry Burst SVG visualizer renders fret glow, strum direction, whammy angle + % readout, tilt/overdrive badge, both sticks, the 8-button nav hub (A/B/X/Y/LB/RB/LT/RT), View/Menu/CRKD buttons and the headstock D-pad. Raw event log beside it. |
| ⚡ **Polling verification** | One button measures the real event rate for 1.5 s and tells you if you're at 1000 Hz or stuck on Bluetooth's 125 Hz. |
| 🔧 **udev one-click fix** | Checks `/etc/udev/rules.d/99-crkd-guitar.rules` for `MODE="0666"` + `TAG+="uaccess"`, generates the rule for your VID/PID, installs it when sudo allows, otherwise hands you the exact command. |
| 💾 **VDF generator** | Three shipped profiles (**Stage Tour 4452700** hybrid, **Universal XInput**, **KeyJam Mode 9**) + custom remapper JSONs. Atomic write, timestamped backups, backup browser, `steam://` reload helper. |
| 🕹️ **Gamepad-navigable UI** | The whole web UI is operable with the guitar's nav hub or the Deck's own D-pad (`useGamepadNav` hook) — touch-friendly 1280×800 OLED layout. |
| 🎛️ **Decky QAM plugin** | Mode/connection badge + one-press profile switching (Stage Tour / Clone Hero / KeyJam) from the `...` menu inside a game. |
| ✅ **Tested** | 22 unit tests: VDF syntax validity, round-trip parsing, escaping, comment tolerance, backup integrity, atomic writes, mocked-evdev Mode 1 vs Mode 9 classification, udev rule generation. |

## Quick start (Steam Deck)

```bash
# Desktop Mode (or Gaming Mode terminal)
git clone https://github.com/NaustudentX18/crkd-deckforge ~/crkd-deckforge
cd ~/crkd-deckforge
./install.sh
```

The installer:
- creates a venv in `~/crkd-deckforge/.venv` (read-only-root safe),
- installs `fastapi`, `uvicorn`, `websockets`, `python-evdev`, `pyudev`, `vdf`,
- builds the React frontend (skipped gracefully if npm is absent — API-only mode),
- installs & enables `~/.config/systemd/user/crkd-deckforge.service` (auto-starts in **both** Desktop and Gaming Mode),
- optionally installs the udev permission rule and symlinks the Decky plugin.

Then open **http://127.0.0.1:8765** in Steam's built-in browser or Desktop Mode's browser.

> **Note:** port `8765` matches the DeckForge Input Studio ecosystem convention.
> The installer auto-detects a conflict: if something already owns `8765`
> (e.g. an existing DeckForge Input Studio), it switches to `8766` and writes
> the chosen port to `~/.local/share/crkd-deckforge/backend_port.json`, which
> the Decky plugin shim reads to find the backend. You can also force a port
> with `DECKFORGE_PORT=8799 ./install.sh`.

## Usage

### 1. Verify hardware
Dashboard → plug in the dongle / cable / pair Bluetooth. The header badge shows
`Mode 1–8 Gamepad` or `Mode 9 KeyJam` and the transport. Hit **Verify polling rate**
and wiggle the controls — you should see ~1000 Hz on dongle/wired.

### 2. Test inputs
**Live Tester** tab: press frets, strum, dive the whammy, tilt the guitar.
The SVG schematic reacts in real time; the raw log shows exact evdev names/values.

### 3. Write a Steam Input profile
**Steam VDF Mapper** tab:
1. Pick the target — **★ Stage Tour 4452700** is pre-highlighted if installed;
   non-Steam shortcuts (Clone Hero, YARG, emulators) are listed from `shortcuts.vdf`.
2. Pick a profile and hit **⚡ Write .vdf to Steam**. DeckForge:
   - backs up any existing file to `*.vdf.bak-YYYYMMDD-HHMMSS`,
   - atomically writes into `~/.local/share/Steam/userdata/<UID>/config/controller_bases/<APPID>/`,
   - records the active profile for the Decky plugin.
3. Hit **🔄 Reload Steam Input** — Gaming Mode generally still needs a controller
   reconnect (flip the Mode Dial or replug the dongle) or a Steam restart to pick up
   `controller_config` changes; the UI tells you exactly which.

### 4. Switch profiles mid-set (Gaming Mode)
Open the Decky **CRKD DeckForge** plugin from the `...` Quick Access Menu and tap
the profile you want. That's it — no desktop mode.

## Mode Dial cheat-sheet

| Dial | Mode | Use on Deck |
|---|---|---|
| **1** | PC / XInput / HID gamepad | ✅ Primary. Clone Hero, YARG, Stage Tour gamepad input. |
| 2–8 | Alternates (D-input, Switch, Android, PS, custom HID) | Generally not needed on Deck. |
| **9** | **KEYJAM** — composite keyboard + mouse | ✅ Fallback when Gaming Mode ignores Mode 1 (Stage Tour, Fortnite Festival). Right knob stick = mouse. |

Platform slider: **PC** for Deck. Full visual guide in-app (Mode Guide button).

## Architecture

```
crkd-deckforge/
├── install.sh                  # SteamOS installer: venv, deps, systemd user service, optional Decky link
├── backend/
│   ├── main.py                 # FastAPI app: REST + /ws/input WebSocket streamer + static UI
│   ├── device_detector.py      # evdev/pyudev//proc layered detection, Mode 1 vs 9 classify, EventStream, udev rules
│   ├── steam_paths.py          # Steam root/userdata discovery, localconfig + shortcuts.vdf parsing, app scan
│   ├── vdf_generator.py        # dependency-free VDF parse/serialize, atomic safe_write + timestamped backups
│   ├── profiles/               # stage_tour_4452700.json · keyjam_mode9.json · standard_xinput.json
│   └── requirements.txt
├── frontend/                   # React 18 + TS + Vite + Tailwind (OLED-dark, touch-friendly)
│   └── src/
│       ├── App.tsx             # tabbed, gamepad-navigable shell
│       ├── components/         # GuitarVisualizer · ModeGuideModal · SteamProfileEditor · UdevFixCard
│       └── hooks/              # useGamepadNav (D-pad nav) · useInputSocket (WS state machine)
├── decky-plugin/               # plugin.json + main.py shim + src/index.tsx QAM switcher
├── assets/                     # logo.svg + rendered PNGs (this README)
├── docs/GUIDE.md               # full user guide & troubleshooting
└── tests/                      # 22 unit tests (VDF generator + mocked detector)
```

**Design rules honored:**
- *Never `grab()`* — the evdev reader is a passive observer; Steam Input and games keep ownership.
- *Read-only root respected* — venv, state, backups and logs all live under `/home/deck/`.
- *Layered detection* — works with zero pip installs (parses `/proc/bus/input/devices`), upgrades to `evdev`+`pyudev` when available.
- *Atomic writes only* — tempfile + `os.replace`, timestamped `.bak` before every overwrite.

## Development

```bash
cd backend && pip install -r requirements.txt
uvicorn main:app --reload --port 8765          # API
cd frontend && npm install && npm run dev      # UI w/ proxy to :8765
python -m pytest tests/ -q                     # 22 tests
```

## Honest caveats

- Steam's `controller_config` schema has never been formally documented by Valve; DeckForge
  generates the documented public structure, and Big Picture may ask you to confirm a template
  once per game. The KeyJam profile exists precisely because Mode 9 fallback sometimes needs
  that one confirmation.
- CRKD's USB VID/PIDs vary by firmware revision — name-matching (`*CRKD*`, `*Gibson*`) is the
  primary detection signal; add exact IDs to `KNOWN_VENDORS` in `device_detector.py` if needed.
- `evdev` streaming requires the `libevdev` system package (`ujust pacman-install libevdev`
  on SteamOS); without it the app degrades to `/proc` enumeration and the live tester reports
  the missing dependency instead of failing silently.
- Not affiliated with CRKD, Gibson, or Valve. Guitar-shaped trademark courtesy of their owners.

## License

MIT — see [LICENSE](LICENSE).

<p align="center"><i>Forged for the Blueberry Burst. 🫐🎸⚡</i></p>
