"""CRKD DeckForge backend — FastAPI app, REST API, WebSocket input streamer.

Run:  uvicorn main:app --host 127.0.0.1 --port 8765
All state lives under /home/deck/ (read-only-root friendly).
"""
from __future__ import annotations

import asyncio
import json
import os
import subprocess
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import device_detector as dd
import steam_paths as sp
import vdf_generator as vg

BASE_DIR = Path(__file__).resolve().parent
PROFILE_DIR = BASE_DIR / "profiles"
STATE_DIR = Path(os.environ.get("DECKFORGE_STATE", Path.home() / ".local/share/crkd-deckforge"))
STATE_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_PORT = 8765
FALLBACK_PORT = 8766  # used when an existing DeckForge Input Studio holds 8765


def port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """True if something is already listening on `port`."""
    import socket
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex((host, port)) == 0


def resolve_port(preferred: int = DEFAULT_PORT, fallback: int = FALLBACK_PORT) -> int:
    """Pick the port: DECKFORGE_PORT env wins; else preferred if free, else
    fallback if free, else preferred (uvicorn will then fail loudly with the
    clear 'address already in use' message)."""
    env_port = os.environ.get("DECKFORGE_PORT")
    if env_port and env_port.isdigit():
        return int(env_port)
    if not port_in_use(preferred):
        return preferred
    if not port_in_use(fallback):
        return fallback
    return preferred


def write_backend_port_file(port: int) -> None:
    """Publish the chosen port so the Decky plugin / frontend can find us."""
    (STATE_DIR / "backend_port.json").write_text(json.dumps({"port": port}))


app = FastAPI(title="CRKD DeckForge", version="1.0.0",
              description="Controller config, live input visualizer and Steam Input .vdf generator for the CRKD Gibson Les Paul Blueberry Burst Pro on Steam Deck OLED.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ---------------------------------------------------------------- devices --

@app.get("/api/devices")
def api_devices() -> dict:
    devs = dd.list_devices()
    return {
        "count": len(devs),
        "devices": [d.to_dict() for d in devs],
        "crkd": dd.classify_crkd(devs),
        "evdev_available": dd._evdev_available(),
    }


@app.get("/api/udev")
def api_udev_status() -> dict:
    return dd.udev_status()


class UdevInstallReq(BaseModel):
    vid: str | None = None
    pid: str | None = None


@app.post("/api/udev/install")
def api_udev_install(req: UdevInstallReq) -> dict:
    """Generate the udev rule and attempt to install it via sudo tee (SteamOS
    read-only root allows /etc writes under sudo; we never touch the rootfs
    mount itself). If sudo is unavailable we return the exact command."""
    vid = int(req.vid, 16) if req.vid else None
    pid = int(req.pid, 16) if req.pid else None
    rule = dd.udev_rule_text(vid, pid)
    dest = Path("/etc/udev/rules.d/99-crkd-guitar.rules")
    tmp = STATE_DIR / "99-crkd-guitar.rules"
    tmp.write_text(rule)
    result: dict[str, Any] = {"rule": rule, "installed": False}
    try:
        subprocess.run(f"sudo tee {dest} > /dev/null << 'CRKD-EOF'\n{rule}\nCRKD-EOF",
                       shell=True, check=True, capture_output=True, timeout=10)
        subprocess.run(["sudo", "-n", "udevadm", "control", "--reload-rules"],
                       check=True, capture_output=True, timeout=10)
        subprocess.run(["sudo", "-n", "udevadm", "trigger"],
                       check=True, capture_output=True, timeout=10)
        result["installed"] = True
    except Exception:
        result["installed"] = False
        result["manual_command"] = (
            f"sudo tee {dest} > /dev/null << 'EOF'\n{rule}\nEOF && "
            "sudo udevadm control --reload-rules && sudo udevadm trigger"
        )
    return result


# ------------------------------------------------------------------- games --

@app.get("/api/games")
def api_games() -> dict:
    root = sp.find_steam_root()
    return {
        "steam_root": str(root) if root else None,
        "installed": sp.find_installed_games(root),
        "shortcuts": sp.parse_shortcuts(root),
        "userdata": sp.list_userdata(root),
        "stage_tour_appid": sp.STAGE_TOUR_APPID,
    }


@app.get("/api/profiles")
def api_profiles() -> list[dict]:
    out = []
    for p in sorted(PROFILE_DIR.glob("*.json")):
        try:
            data = json.loads(p.read_text())
            meta = data.get("meta", {})
            out.append({
                "id": p.stem, "name": meta.get("name", p.stem),
                "description": meta.get("description", ""),
                "mode_dial": meta.get("mode_dial", "?"),
                "platform_slider": meta.get("platform_slider", "PC"),
                "target_appid": meta.get("target_appid", "0"),
                "binding_count": len(data.get("bindings", [])),
            })
        except Exception as exc:
            out.append({"id": p.stem, "name": p.stem, "error": str(exc)})
    return out


@app.get("/api/profiles/{profile_id}/preview", response_class=PlainTextResponse)
def api_profile_preview(profile_id: str) -> str:
    try:
        prof = vg.load_profile(PROFILE_DIR, profile_id)
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc))
    appid = prof.get("meta", {}).get("target_appid", "0") or "0"
    return vg.build_controller_config_vdf(prof, appid)


class ApplyReq(BaseModel):
    profile_id: str
    appid: str = sp.STAGE_TOUR_APPID
    userid: str | None = None


@app.post("/api/profiles/{profile_id}/apply")
def api_profile_apply(profile_id: str, req: ApplyReq) -> dict:
    try:
        prof = vg.load_profile(PROFILE_DIR, profile_id)
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc))
    root = sp.find_steam_root()
    if not root:
        raise HTTPException(404, "Steam installation not found on this machine")
    uid = req.userid or sp._guess_primary_userid()
    if not uid:
        raise HTTPException(404, "No Steam userdata directory found")
    text = vg.build_controller_config_vdf(prof, req.appid)
    written: list[dict] = []
    # 1) Canonical location Gaming Mode reads first:
    #    steamapps/common/Steam Controller Configs/<USER_ID>/config/<APP_ID>/
    canonical = sp.controller_configs_dir(root, uid, req.appid)
    if canonical:
        written.append(vg.safe_write(canonical / f"{profile_id}.vdf", text))
    # 2) Legacy per-user location kept in sync for older Steam builds
    legacy = root / "userdata" / uid / "config" / "controller_bases" / req.appid
    written.append(vg.safe_write(legacy / f"{profile_id}.vdf", text))
    # 3) Synchronize the template/config reference in localconfig.vdf so
    #    Gaming Mode resolves this profile for this AppID instead of
    #    falling back to (or overwriting) a default template.
    lc_info = None
    lc = sp.localconfig_path(root, uid)
    if lc:
        try:
            lc_info = vg.sync_localconfig(lc, req.appid, profile_id)
        except Exception as exc:
            lc_info = {"error": str(exc)}
    info = written[0]
    info.update({"appid": req.appid, "userid": uid,
                 "config_dir": str(canonical or legacy),
                 "written": [w["target"] for w in written],
                 "localconfig_sync": lc_info,
                 "reload_hint": sp.steam_relaunch_hint()})
    # record active profile for the Decky plugin
    (STATE_DIR / "active_profile.json").write_text(json.dumps(
        {"profile_id": profile_id, "appid": req.appid, "userid": uid, "at": time.time()}))
    return info


@app.get("/api/profiles/backups")
def api_backups() -> list[dict]:
    root = sp.find_steam_root()
    if not root:
        return []
    uid = sp._guess_primary_userid()
    bases = [
        root / "userdata" / uid / "config" / "controller_bases",
        root / "steamapps" / "common" / "Steam Controller Configs" / uid / "config",
        root / "userdata" / uid / "config",  # localconfig.vdf backups live here
    ]
    out: list[dict] = []
    seen: set[str] = set()
    for base in bases:
        targets = [base] if base.name == "config" else (
            [d for d in sorted(base.glob("*"))] if base.exists() else [])
        for appdir in targets:
            if not appdir.is_dir():
                continue
            for b in vg.list_backups(appdir):
                if b["path"] not in seen:
                    seen.add(b["path"])
                    out.append(b)
    return sorted(out, key=lambda d: d["mtime"], reverse=True)


@app.get("/api/active-profile")
def api_active_profile() -> dict:
    f = STATE_DIR / "active_profile.json"
    if f.exists():
        try:
            return json.loads(f.read_text())
        except Exception:
            pass
    return {"profile_id": None}


@app.post("/api/steam/reload")
def api_steam_reload() -> dict:
    """Best-effort trigger of Steam's controller-config URI. Gaming Mode
    generally needs a controller reconnect or Steam restart; we tell the
    user exactly what to do."""
    uri = "steam://controllers/configure"
    triggered = False
    for opener in ("xdg-open", "gio"):
        try:
            cmd = [opener, uri] if opener == "xdg-open" else [opener, "open", uri]
            subprocess.run(cmd, check=True, capture_output=True, timeout=5)
            triggered = True
            break
        except Exception:
            continue
    return {"uri": uri, "triggered": triggered, "hint": sp.steam_relaunch_hint()}


@app.get("/api/polling")
def api_polling(device: str) -> dict:
    """Measure live event rate for ~1.5 s. Blocks briefly; called from the
    Dashboard 'Verify polling' button."""
    stream = dd.EventStream(device, on_event=lambda e: None)
    stream.start()
    time.sleep(1.5)
    stats = stream.polling_stats()
    stream.stop()
    return {"device": device, **stats,
            "verdict": ("1000Hz confirmed" if (stats.get("hz") or 0) > 800
                        else "high rate" if (stats.get("hz") or 0) > 200
                        else "low rate (Bluetooth?) or idle — wiggle the controls"
                        if stats.get("samples") else "no events received")}


# ------------------------------------------------------------- websocket ----

@app.websocket("/ws/input")
async def ws_input(ws: WebSocket) -> None:
    await ws.accept()
    queue: asyncio.Queue = asyncio.Queue(maxsize=256)
    loop = asyncio.get_running_loop()

    def push(ev: dict) -> None:
        # EventStream fires from a worker thread — queue mutation must be
        # marshalled onto the event loop or waiters never wake.
        loop.call_soon_threadsafe(_safe_put, queue, ev)

    def _safe_put(q: asyncio.Queue, ev: dict) -> None:
        try:
            q.put_nowait(ev)
        except asyncio.QueueFull:
            pass

    stream: dd.EventStream | None = None
    read_task: asyncio.Task | None = None
    stop_event: asyncio.Event | None = None
    try:
        first = await ws.receive_text()
        msg = json.loads(first)
        if msg.get("action") == "start" and msg.get("path"):
            if dd._evdev_available():
                # Preferred path: non-blocking asyncio reads over the evdev
                # fd. Never grabs the device, so Stage Tour / the active game
                # keep exclusive input access.
                stop_event = asyncio.Event()
                read_task = asyncio.create_task(
                    dd.async_read_loop(msg["path"], push, stop_event))
                await ws.send_json({"type": "info", "msg": f"streaming {msg['path']} (async)",
                                    "polling": {"hz": None, "samples": 0}})
            else:
                stream = dd.EventStream(msg["path"], on_event=push)
                stream.start()
                await ws.send_json({"type": "info", "msg": f"streaming {msg['path']}",
                                    "polling": stream.polling_stats()})
        elif msg.get("action") == "list":
            await ws.send_json({"type": "info", "devices": dd.classify_crkd(dd.list_devices())})
        while True:
            ev = await queue.get()
            await ws.send_json(ev)
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await ws.send_json({"type": "error", "error": str(exc)})
        except Exception:
            pass
    finally:
        if stop_event:
            stop_event.set()
        if read_task:
            read_task.cancel()
        if stream:
            stream.stop()


# ------------------------------------------------------------- static UI ----

DIST = BASE_DIR.parent / "frontend" / "dist"
if DIST.exists():
    # Serve the built SPA (incl. /logo.svg). API/WS routes registered above
    # take precedence; this mount is the fallback for everything else.
    app.mount("/", StaticFiles(directory=DIST, html=True), name="ui")

if __name__ == "__main__":
    import uvicorn
    port = resolve_port()
    write_backend_port_file(port)
    uvicorn.run(app, host="127.0.0.1", port=port)
