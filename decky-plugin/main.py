"""Decky Loader backend for CRKD DeckForge.

Decky loads this file as the plugin's Python backend (via Decky's bundled
python — a runtime that does NOT share the project venv). Everything here
uses ONLY the Python standard library: json, os, urllib.request, pathlib.

It exposes two endpoints consumed by the QAM frontend:
  GET  /crkd_deckforge/status      -> connection/mode summary
  POST /crkd_deckforge/switch      -> {"profile_id": "..."} activates profile

The heavy lifting stays in the main FastAPI service (default :8765, falls
back to :8766 when an existing DeckForge Input Studio occupies 8765); this
shim forwards to it so there is exactly one source of truth. The backend
port is discovered, never hardcoded:
  1. $DECKFORGE_BACKEND (full base URL) or $DECKFORGE_PORT (number)
  2. $DECKFORGE_STATE/backend_port.json (written by backend at startup)
  3. live probe of 8765, then 8766
"""
import json
import os
import urllib.request
from pathlib import Path

_STATE_DIR = Path(os.environ.get("DECKFORGE_STATE",
                                 Path.home() / ".local/share/crkd-deckforge"))
_CANDIDATE_PORTS = (8765, 8766)
_backend_cache: str | None = None


def _probe(base: str) -> bool:
    try:
        with urllib.request.urlopen(base + "/api/devices", timeout=0.6) as r:
            return r.status == 200
    except Exception:
        return False


def backend_base() -> str:
    """Resolve the backend base URL (stdlib only, cached after first hit)."""
    global _backend_cache
    if _backend_cache:
        return _backend_cache
    env_url = os.environ.get("DECKFORGE_BACKEND")
    if env_url:
        _backend_cache = env_url.rstrip("/")
        return _backend_cache
    env_port = os.environ.get("DECKFORGE_PORT")
    if env_port and env_port.isdigit():
        _backend_cache = f"http://127.0.0.1:{int(env_port)}"
        return _backend_cache
    port_file = _STATE_DIR / "backend_port.json"
    if port_file.exists():
        try:
            port = int(json.loads(port_file.read_text()).get("port", 0))
            if port:
                _backend_cache = f"http://127.0.0.1:{port}"
                return _backend_cache
        except Exception:
            pass
    for port in _CANDIDATE_PORTS:
        base = f"http://127.0.0.1:{port}"
        if _probe(base):
            _backend_cache = base
            return base
    # Nothing answering: fall back to the documented default so error
    # messages still make sense.
    _backend_cache = "http://127.0.0.1:8765"
    return _backend_cache


def _get(path: str):
    with urllib.request.urlopen(backend_base() + path, timeout=2) as r:
        return json.loads(r.read())


def _post(path: str, payload: dict):
    req = urllib.request.Request(
        backend_base() + path, data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())


def get_status():
    try:
        devs = _get("/api/devices")
        active = _get("/api/active-profile")
        crkd = devs.get("crkd", {})
        return {
            "ok": True,
            "backend": backend_base(),
            "detected": crkd.get("detected", False),
            "mode": crkd.get("mode", "unknown"),
            "connection": crkd.get("connection", "unknown"),
            "active_profile": active.get("profile_id"),
            "device_count": devs.get("count", 0),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc),
                "hint": "Is crkd-deckforge.service running? systemctl --user status crkd-deckforge"}


def switch_profile(profile_id: str, appid: str = "4452700"):
    return _post(f"/api/profiles/{profile_id}/apply", {"profile_id": profile_id, "appid": appid})


# Decky python plugin entrypoints (name-matched by the loader)
def plugin_ready():
    return get_status()


def quick_access_menu_state():
    """Called by the QAM UI each time the ... menu opens."""
    return get_status()