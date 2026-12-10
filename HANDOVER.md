# CRKD DeckForge — Session Handover

> Drop this file (or its contents) into a new Hermes session as the opening context.
> Last updated: 2026-12-10. Author of prior session: Hermes Agent.

## 1. What this project is

**CRKD DeckForge** — a web app + Decky Loader plugin that configures the **CRKD Gibson Les Paul
Blueberry Burst Pro** guitar controller on **Steam Deck OLED (SteamOS)**. It detects the guitar,
visualizes live input, and writes Steam Input `controller_config` `.vdf` files so the controller
works in Gaming Mode (target game: **Stage Tour, AppID 4452700**; also Clone Hero, YARG).

Stack: **Python 3.11+ / FastAPI / Uvicorn / WebSockets** backend + **React 18 / TS / Vite /
Tailwind** frontend + **Decky QAM** plugin. Dark OLED-black UI, "berry" purple accent.

## 2. Current status — COMPLETE & SHIPPED

- ✅ **22/22 pytest tests pass** (`/tmp/dfvenv/bin/python -m pytest tests/ -q`).
- ✅ **Frontend builds clean** (`cd frontend && npm run build` → exit 0, ~170 kB JS).
- ✅ **Backend live-tested** on `127.0.0.1:8799`: `/api/devices`, `/api/profiles`, VDF preview,
  apply (correctly 404s "No Steam userdata directory" on this non-Deck host), `/ws/input`
  WebSocket stream + error path all verified.
- ✅ **Published**: https://github.com/NaustudentX18/crkd-deckforge (public, branch `main`,
  commit `8891ea2`). Remote content verified via `gh api`.
- ✅ Custom logo (SVG + 256/512/1280 PNG), 3 UI screenshots, README, `docs/GUIDE.md`, MIT LICENSE.
- ✅ `install.sh` for SteamOS (venv + systemd user service on 8765, read-only-root safe).

**Nothing is mid-flight.** All background jobs are finished; all stale dev servers were killed
(this session ended with zero `dfvenv` uvicorn processes running).

## 3. Where things live

| Thing | Path / value |
|---|---|
| Project root | `/home/forest/crkd-deckforge/` |
| Test venv | `/tmp/dfvenv` (Python 3.14.9; has fastapi, uvicorn, websockets, pytest, httpx — **NOT** evdev/pyudev/vdf, so `/proc` fallback paths are what tests exercise) |
| GitHub remote | `https://github.com/NaustudentX18/crkd-deckforge.git` |
| Git identity | `jake m` / `forestgemini1992@gmail.com` (set per-commit with `-c user.name/-c user.email`; no global config needed) |
| Default port | **8765** (`DECKFORGE_PORT` env override). ⚠️ On THIS dev box, port 8765 is already taken by the *existing* DeckForge Input Studio (pid varies, has auth) — use **8799** for local smoke tests. |
| Reference ecosystem | `/home/forest/deckforge-input-studio/` (the older Nov-13 project this mirrors architecturally — do NOT modify) |

## 4. How to run it

```bash
# Backend (API + serves built SPA)
cd /home/forest/crkd-deckforge/backend
/tmp/dfvenv/bin/uvicorn main:app --host 127.0.0.1 --port 8799   # 8765 is taken on this box

# Frontend dev (optional; proxies /api and /ws to :8765 — change target if using 8799)
cd /home/forest/crkd-deckforge/frontend && npm run dev

# Tests
cd /home/forest/crkd-deckforge && /tmp/dfvenv/bin/python -m pytest tests/ -q
```

To stop a dev server: `pkill -f "/tmp/dfvenv/bin/uvicorn main:ap[p]"` (the `[p]` avoids
matching the pkill command's own line).

## 5. Key architecture facts (don't re-derive)

- **Detection is layered & passive**: `evdev` → `pyudev` → `/proc/bus/input/devices` fallback.
  Never `device.grab()` — Steam Input/games keep exclusive ownership; DeckForge only observes.
- **CRKD identification** = name-substring match (`CRKD_NAME_TOKENS`: crkd, gibson, les paul,
  lespaul, blueberry, epiphone). VID/PID (`KNOWN_VENDORS`) is a *heuristic only* — real IDs are
  UNVERIFIED (test fixture uses vendor=0079/product=1234 as sample data, not truth).
- **VDF**: single entry point `build_controller_config_vdf(prof, appid)`; tokenizer-based parser
  (not line/regex); `safe_write` = tempfile + `os.replace` + timestamped `.bak` before overwrite.
- **Mode Dial semantics**: Mode 1 = PC/XInput/gamepad (primary); **Mode 9 = KeyJam** composite
  keyboard+mouse (fallback for Stage Tour / Fortnite Festival). Platform slider: **PC** on Deck.
- **Stage Tour AppID = 4452700**; universal/KeyJam profiles use appid `0`.
- Fret colors: green `#3ddc84`, red `#ff4d4d`, yellow `#ffd23d`, blue `#4da6ff`, orange `#ff9a3d`;
  accent berry `#6d5bd0`.

## 6. Known UNVERIFIED items (need a real Steam Deck OLED)

1. **No real CRKD hardware** was available — detection/visualizer never tested against a live device.
2. **Steam never loaded a generated `.vdf`** — the `controller_config` schema is Valve-undocumented;
   Big Picture may ask to confirm a template once per game. KeyJam profile is the fallback for that.
3. **Decky QAM runtime contract assumed** — `decky-plugin/src/index.tsx` was made self-contained
   (no `decky-api` import) but Decky's default-export loading was not verified on a real Deck.
4. **`python-evdev`/`pyudev` install on SteamOS** untested — venv approach sidesteps PEP-668, but
   the wheel/build path on the Deck's read-only root wasn't exercised. Needs `libevdev` system pkg
   (`ujust pacman-install libevdev`).
5. **Mode 9 KeyJam keystroke map** (A/S/D/F/G frets, W/Space strum, right-stick→mouse) is plausible,
   derived from the composite-HID concept, never tested.

## 7. Credentials / secrets policy

- GitHub auth is via `gh` CLI keyring (account **NaustudentX18**). Token value is never echoed.
- GitHub **MCP** token lacks repo-create scope → use `gh repo create` / `gh api` / `git push` instead.
- No secrets are committed. `.gitignore` excludes venvs, node_modules, dist, logs, `*.db`.

## 8. Suggested next steps (if asked)

- On a real Steam Deck OLED: run `./install.sh`, pair the guitar, verify detection + live tester,
  apply the Stage Tour `.vdf`, confirm Gaming Mode picks it up, and test the Decky QAM switcher.
- Merge as a module into `/home/forest/deckforge-input-studio/` if the user wants single-ecosystem
  (only file listings were compared; API/plugin ABI compatibility is unverified).
- Add real CRKD VID/PIDs to `KNOWN_VENDORS` once confirmed via `lsusb` on actual hardware.

## 9. Environment quick facts

- Host: Linux 7.3.6-omarchy, user `forest`, home `/home/forest`.
- Python 3.14.9, Node/npm 26.14.0 (mise), PIL 13.0.0, `rsvg-convert` + ImageMagick present.
- Working scratch dir: `/home/forest/.hermes/cache/scratch`.
