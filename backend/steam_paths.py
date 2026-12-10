"""Steam path discovery + localconfig/shortcuts parsing for SteamOS.

Steam on the Deck OLED lives in ~/.local/share/Steam (symlinked under
/var/home/deck). Everything this module touches is user-writable — the
read-only root filesystem is never targeted.
"""
from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

from vdf_generator import parse_vdf

STAGE_TOUR_APPID = "4452700"
STAGE_TOUR_NAME = "Stage Tour"

STEAM_ROOT_CANDIDATES = [
    Path(os.environ.get("STEAM_PATH", "")) if os.environ.get("STEAM_PATH") else None,
    Path("/home/deck/.local/share/Steam"),
    Path("/var/home/deck/.local/share/Steam"),          # SteamOS Home flatpak-style path
    Path.home() / ".local/share/Steam",
    Path.home() / ".steam/steam",
    Path("/usr/share/steam"),
]

RHYTHM_GAME_HINTS = {
    "clone hero": "clone-hero",
    "yarg": "yarg",
    "rock band": "rockband",
    "stage tour": "stage-tour",
    "fortnite festival": "festival",
    "melody": "rhythm",
}


def find_steam_root() -> Path | None:
    for cand in STEAM_ROOT_CANDIDATES:
        if cand and (cand / "userdata").exists():
            return cand
    for cand in STEAM_ROOT_CANDIDATES:
        if cand and cand.exists():
            return cand
    return None


def list_userdata(root: Path | None = None) -> list[dict]:
    root = root or find_steam_root()
    if not root:
        return []
    ud = root / "userdata"
    if not ud.exists():
        return []
    out = []
    for p in sorted(ud.iterdir()):
        if p.is_dir() and p.name.isdigit():
            lc = p / "config/localconfig.vdf"
            account = ""
            if lc.exists():
                try:
                    data = parse_vdf(lc.read_text(errors="replace"))
                    users = data.get("UserRoamingConfig", {}).get("LocalConfig",
                            data.get("UserLocalConfigStore", {})).get("friends", {})
                    for _uid, u in users.items():
                        if isinstance(u, dict) and u.get("name"):
                            account = u["name"]
                            break
                except Exception:
                    pass
            out.append({"userid": p.name, "path": str(p), "account_hint": account,
                        "is_primary_guess": p.name == _guess_primary_userid()})
    return out


def _guess_primary_userid() -> str:
    """Most recently used userdata dir (highest mtime) — a good default guess."""
    root = find_steam_root()
    if not root:
        return ""
    ud = root / "userdata"
    if not ud.exists():
        return ""
    dirs = [p for p in ud.iterdir() if p.is_dir() and p.name.isdigit()]
    if not dirs:
        return ""
    return max(dirs, key=lambda p: p.stat().st_mtime).name


def parse_localconfig(root: Path | None = None) -> dict:
    """Return parsed localconfig.vdf for the (guessed) active user, or {}."""
    root = root or find_steam_root()
    if not root:
        return {}
    uid = _guess_primary_userid()
    lc = root / "userdata" / uid / "config/localconfig.vdf"
    if not lc.exists():
        return {}
    try:
        return parse_vdf(lc.read_text(errors="replace"))
    except Exception:
        return {}


def controller_config_dir(root: Path | None = None, userid: str | None = None,
                          app_id: str = STAGE_TOUR_APPID) -> Path | None:
    root = root or find_steam_root()
    if not root:
        return None
    uid = userid or _guess_primary_userid()
    return root / "userdata" / uid / "config" / "controller_bases" / app_id


def controller_configs_dir(root: Path | None = None, userid: str | None = None,
                           app_id: str = STAGE_TOUR_APPID) -> Path | None:
    """Steam's canonical per-app controller config location:
    <steam_root>/steamapps/common/Steam Controller Configs/<USER_ID>/config/<APP_ID>/
    This is where Gaming Mode looks first; writing here (instead of only the
    legacy userdata/controller_bases path) is what stops Steam from silently
    ignoring or overwriting the generated profile.
    """
    root = root or find_steam_root()
    if not root:
        return None
    uid = userid or _guess_primary_userid()
    return root / "steamapps" / "common" / "Steam Controller Configs" / uid / "config" / app_id


def localconfig_path(root: Path | None = None, userid: str | None = None) -> Path | None:
    root = root or find_steam_root()
    if not root:
        return None
    uid = userid or _guess_primary_userid()
    if not uid:
        return None
    return root / "userdata" / uid / "config" / "localconfig.vdf"


def find_installed_games(root: Path | None = None) -> list[dict]:
    """Scan libraryfolders.vdf + appmanifest files for installed titles."""
    root = root or find_steam_root()
    if not root:
        return []
    libdirs: list[Path] = [root]
    lf = root / "steamapps/libraryfolders.vdf"
    if lf.exists():
        try:
            data = parse_vdf(lf.read_text(errors="replace"))
            for _k, v in data.items():
                if isinstance(v, dict) and "path" in v:
                    libdirs.append(Path(v["path"]))
        except Exception:
            pass
    games: list[dict] = []
    seen: set[str] = set()
    for lib in libdirs:
        apps = lib / "steamapps"
        if not apps.exists():
            continue
        for mf in apps.glob("appmanifest_*.acf"):
            m = re.fullmatch(r"appmanifest_(\d+)\.acf", mf.name)
            if not m:
                continue
            appid = m.group(1)
            if appid in seen:
                continue
            seen.add(appid)
            name = appid
            try:
                data = parse_vdf(mf.read_text(errors="replace"))
                name = data.get("AppState", {}).get("name", appid)
            except Exception:
                pass
            hint = _classify(name)
            games.append({
                "appid": appid, "name": name, "library": str(lib),
                "manifest": str(mf), "category": hint,
                "featured": appid == STAGE_TOUR_APPID or name.lower().startswith(STAGE_TOUR_NAME.lower()),
            })
    games.sort(key=lambda g: (not g["featured"], g["name"].lower()))
    return games


def _classify(name: str) -> str:
    n = name.lower()
    for hint, cat in RHYTHM_GAME_HINTS.items():
        if hint in n:
            return cat
    return "other"


def parse_shortcuts(root: Path | None = None, userid: str | None = None) -> list[dict]:
    """Non-Steam shortcuts (Clone Hero, YARG, emulators...) from shortcuts.vdf."""
    root = root or find_steam_root()
    if not root:
        return []
    uid = userid or _guess_primary_userid()
    sc = root / "userdata" / uid / "config/shortcuts.vdf"
    if not sc.exists():
        # some installs keep it one level up
        alt = root / "userdata" / uid / "shortcuts.vdf"
        sc = alt if alt.exists() else sc
    if not sc.exists():
        return []
    try:
        data = parse_vdf(sc.read_text(errors="replace"))
    except Exception:
        return []
    out = []
    node = data.get("shortcuts", {})
    for k, v in node.items():
        if not isinstance(v, dict):
            continue
        if k in ("item_config_version", "shortcut_count", "add_shortcut"):
            continue
        appid = v.get("appid", "")
        name = v.get("appName", "")
        exe = v.get("exe", "")
        launch = v.get("LaunchOptions", "")
        if not name and not exe:
            continue
        out.append({
            "shortcut_id": k if k.isdigit() else appid,
            "appid": appid, "name": name or "(unnamed shortcut)",
            "exe": exe, "launch_options": launch,
            "category": _classify(name + " " + exe),
            "is_nonsteam": True,
        })
    return out


def steam_relaunch_hint() -> dict:
    return {
        "uri": "steam://controllers/configure",
        "note": ("Steam does not hot-reload controller_config files while Gaming "
                 "Mode is running. Apply the profile, then either reconnect the "
                 "controller (toggle Mode Dial / unplug dongle) or restart Steam "
                 "from Desktop Mode. The URI above opens Steam Input on devices "
                 "that support it."),
    }
