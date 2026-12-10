"""Decky Loader backend for CRKD DeckForge.

Decky loads this file as the plugin's Python backend (via Decky's bundled
python). It exposes two endpoints consumed by the QAM frontend:
  GET  /crkd_deckforge/status      -> connection/mode summary
  POST /crkd_deckforge/switch      -> {"profile_id": "..."} activates profile

The heavy lifting stays in the main FastAPI service on :8765; this shim
forwards to it so there is exactly one source of truth.
"""
import json
import urllib.request

BACKEND = "http://127.0.0.1:8765"


def _get(path: str):
    with urllib.request.urlopen(BACKEND + path, timeout=2) as r:
        return json.loads(r.read())


def _post(path: str, payload: dict):
    req = urllib.request.Request(
        BACKEND + path, data=json.dumps(payload).encode(),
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
            "detected": crkd.get("detected", False),
            "mode": crkd.get("mode", "unknown"),
            "connection": crkd.get("connection", "unknown"),
            "active_profile": active.get("profile_id"),
            "device_count": devs.get("count", 0),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc), "hint": "Is crkd-deckforge.service running? systemctl --user status crkd-deckforge"}


def switch_profile(profile_id: str, appid: str = "4452700"):
    return _post(f"/api/profiles/{profile_id}/apply", {"profile_id": profile_id, "appid": appid})


# Decky python plugin entrypoints (name-matched by the loader)
def plugin_ready():
    return get_status()


def quick_access_menu_state():
    """Called by the QAM UI each time the ... menu opens."""
    return get_status()
