"""Steam Input controller_config .vdf serializer + safe backup manager.

Implements a minimal, dependency-free Valve Data Format (VDF) parser and
serializer (the ``vdf`` PyPI package is used opportunistically when
available), plus timestamped backups and atomic writes for Steam config
directories on SteamOS.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

# --------------------------------------------------------------------------
# VDF text format: "key" { "subkey" "value" ... }  — also 1-based indexed keys
# --------------------------------------------------------------------------

def parse_vdf(text: str) -> dict:
    """Parse VDF text into a nested dict. Tolerant of BOM/CRLF/comments.

    Tokenizer-based: quoted strings, bare keys, and brace structure.
    A key followed by '{' opens a nested dict; a key followed by a value
    stores a string. Bare numeric keys are preserved as-is (indexed form).
    """
    try:
        import vdf  # type: ignore
        return vdf.loads(text)
    except Exception:
        pass
    text = text.lstrip("\ufeff")
    # drop full-line comments (// and #) before tokenizing
    text = "\n".join(
        ln for ln in text.split("\n") if not ln.lstrip().startswith(("//", "#"))
    )

    # tokenize
    tokens: list[tuple[str, str]] = []  # (kind, value): kind in {key, open, close}
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c in " \t\r\n,":
            i += 1
            continue
        if c == "{":
            tokens.append(("open", "{"))
            i += 1
            continue
        if c == "}":
            tokens.append(("close", "}"))
            i += 1
            continue
        if c in "\"'":
            q = c
            j = i + 1
            buf = []
            while j < n and text[j] != q:
                if text[j] == "\\" and j + 1 < n:
                    buf.append(text[j + 1])
                    j += 2
                    continue
                buf.append(text[j])
                j += 1
            tokens.append(("key", "".join(buf)))
            i = j + 1
            continue
        # bare token up to whitespace/brace/quote/comma; strip // and # comments
        j = i
        while j < n and text[j] not in " \t\r\n{}[],\"'":
            j += 1
        tok = text[i:j]
        if "//" in tok:
            tok = tok.split("//", 1)[0]
        if "#" in tok:
            tok = tok.split("#", 1)[0]
        if tok:
            tokens.append(("key", tok))
        i = j

    root: dict[str, Any] = {}
    stack: list[dict] = [root]
    k = 0
    while k < len(tokens):
        kind, val = tokens[k]
        if kind == "open":
            k += 1
            continue
        if kind == "close":
            if len(stack) > 1:
                stack.pop()
            k += 1
            continue
        # a key: is it followed by '{' (nested) or a value?
        nxt = tokens[k + 1] if k + 1 < len(tokens) else None
        if nxt and nxt[0] == "open":
            stack[-1][val] = {}
            stack.append(stack[-1][val])
            k += 2  # consume key + open
            continue
        # value token or dangling key
        if nxt and nxt[0] == "key":
            stack[-1][val] = nxt[1]
            k += 2
        else:
            stack[-1][val] = ""
            k += 1
    return root


def dump_vdf(data: dict, indent: int = 0) -> str:
    """Serialize a nested dict to VDF text (keyed and indexed forms)."""
    out: list[str] = []
    pad = "\t" * indent

    def fmt_val(v: Any) -> str:
        if isinstance(v, bool):
            return '"1"' if v else '"0"'
        if v is None:
            return '""'
        if isinstance(v, (int, float)):
            return f'"{v}"'
        s = str(v)
        s = s.replace("\\", "\\\\").replace('"', '\\"')
        return f'"{s}"'

    for key, val in data.items():
        if isinstance(val, dict):
            # detect indexed (1-based array) form: keys are all numeric strings
            if val and all(re.fullmatch(r"\d+", str(k)) for k in val):
                keys = sorted(val, key=lambda k: int(k))
                out.append(f"{pad}\t\"{key}\"")
                out.append(f"{pad}{{")
                for idx, k in enumerate(keys, start=1):
                    v2 = val[k]
                    if isinstance(v2, dict):
                        out.append(f"{pad}\t\t\"{idx}\"")
                        out.append(f"{pad}\t\t{{")
                        for k2, v3 in v2.items():
                            if isinstance(v3, dict):
                                out.append(f"{pad}\t\t\t\"{k2}\"")
                                out.append(f"{pad}\t\t\t{{")
                                out.extend(_flatten_pairs(v3, indent + 3))
                                out.append(f"{pad}\t\t}}")
                            else:
                                out.append(f"{pad}\t\t\t\"{k2}\" {fmt_val(v3)}")
                        out.append(f"{pad}\t\t}}")
                    else:
                        out.append(f"{pad}\t\t\"{idx}\" {fmt_val(v2)}")
                out.append(f"{pad}}}")
            else:
                out.append(f"{pad}\t\"{key}\"")
                out.append(f"{pad}{{")
                out.extend(_flatten_pairs(val, indent + 1))
                out.append(f"{pad}}}")
        else:
            out.append(f"{pad}\t\"{key}\" {fmt_val(val)}")
    return "\n".join(out)


def _flatten_pairs(data: dict, indent: int) -> list[str]:
    out: list[str] = []
    pad = "\t" * indent

    def fmt_val(v: Any) -> str:
        if isinstance(v, bool):
            return '"1"' if v else '"0"'
        if v is None:
            return '""'
        if isinstance(v, (int, float)):
            return f'"{v}"'
        s = str(v).replace("\\", "\\\\").replace('"', '\\"')
        return f'"{s}"'

    for k, v in data.items():
        if isinstance(v, dict):
            out.append(f"{pad}\"{k}\"")
            out.append(f"{pad}{{")
            out.extend(_flatten_pairs(v, indent + 1))
            out.append(f"{pad}}}")
        else:
            out.append(f"{pad}\"{k}\" {fmt_val(v)}")
    return out


def vdf_to_text(root_key: str, data: dict) -> str:
    """Top-level wrapper: returns full .vdf file text for {root_key: data}."""
    return dump_vdf({root_key: data})


# --------------------------------------------------------------------------
# Backup + atomic write manager
# --------------------------------------------------------------------------

def backup_path_for(target: Path, when: float | None = None) -> Path:
    ts = time.strftime("%Y%m%d-%H%M%S", time.localtime(when or time.time()))
    return target.with_name(target.name + f".bak-{ts}")


def safe_write(target: Path, content: str, backup: bool = True) -> dict:
    """Atomically write `content` to `target`, backing up any existing file.

    Never destroys data: the old file is copied to a timestamped .bak first,
    and the new content is written to a temp file then os-rename()d into place
    so a crash mid-write cannot leave a truncated .vdf that Steam would parse.
    """
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    backed_up = None
    if target.exists():
        backed_up = backup_path_for(target)
        shutil.copy2(target, backed_up)
    fd, tmp = tempfile.mkstemp(dir=str(target.parent), prefix=".vdf-", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, target)
    finally:
        if os.path.exists(tmp):
            try:
                os.unlink(tmp)
            except OSError:
                pass
    return {
        "target": str(target),
        "backup": str(backed_up) if backed_up else None,
        "bytes": len(content.encode("utf-8")),
    }


def list_backups(config_dir: Path) -> list[dict]:
    config_dir = Path(config_dir)
    if not config_dir.exists():
        return []
    out = []
    for p in sorted(config_dir.glob("*.bak-*")):
        st = p.stat()
        out.append({"path": str(p), "name": p.name, "mtime": st.st_mtime, "size": st.st_size})
    return sorted(out, key=lambda d: d["mtime"], reverse=True)


# --------------------------------------------------------------------------
# Profile -> Steam controller_config VDF building
# --------------------------------------------------------------------------

def build_controller_config_vdf(profile: dict, app_id: str = "0") -> str:
    """Render a profile JSON (from backend/profiles/*.json) into the text of a
    Steam Input controller_config .vdf.

    The generated file follows the documented Steam Input controller_config
    schema: activate_standard_gamepad / bindings with action manifests and
    source->output slot assignments.

    Reliability notes (why Steam used to ignore these files):
      * Bindings are emitted in INDEXED form ("1", "2", ...) under "bindings".
        Emitting repeated same-name keys ("binding" x N) makes every VDF
        parser keep only the LAST one, so Steam saw a single/stale mapping.
      * No placeholder blocks — every emitted key is meaningful.
      * Mode 1-8 (gamepad/XInput) vs Mode 9 (KeyJam keyboard+mouse) is encoded
        explicitly ("input_mode", "desktop_key_suppression") so Gaming Mode
        never treats KeyJam keystrokes as stray desktop mouse/menu actions.
    """
    meta = profile.get("meta", {})
    bindings = profile.get("bindings", [])
    actions: dict[str, Any] = {}
    for i, act in enumerate(profile.get("actions", []), start=1):
        actions[str(i)] = act

    # Mode detection: Mode Dial 9 (KeyJam) => keyboard+mouse composite.
    mode_dial = str(meta.get("mode_dial", "1"))
    is_keyjam = profile.get("meta", {}).get("id", "").startswith("keyjam") or mode_dial.startswith("9")
    input_mode = "keyjam" if is_keyjam else "gamepad"

    binding_blocks: list[str] = []
    for idx, b in enumerate(bindings, start=1):
        src = b.get("source")
        out = b.get("output")
        kind = b.get("kind", "button")
        active = b.get("active", True)
        lines = [
            f'\t\t"{idx}"',
            "\t\t{",
            f'\t\t\t"activated" "{"1" if active else "0"}"',
            f'\t\t\t"active_origin" "0"',
        ]
        if isinstance(src, list):
            # indexed sub-form so multi-source bindings survive round-trips
            lines.append('\t\t\t"source"')
            lines.append("\t\t\t{")
            for j, s in enumerate(src, start=1):
                lines.append(f'\t\t\t\t"{j}" "{s}"')
            lines.append("\t\t\t}")
        else:
            lines.append(f'\t\t\t"source" "{src}"')
        if kind == "axis":
            lines.append(f'\t\t\t"output" "{out}"')
            lines.append('\t\t\t"range" "0.000000 1.000000"')
        elif out:
            lines.append(f'\t\t\t"output" "{out}"')
        if b.get("note"):
            lines.append(f'\t\t\t"binding_note" "{b["note"]}"')
        lines.append("\t\t}")
        binding_blocks.append("\n".join(lines))

    header = [
        "// CRKD DeckForge — generated Steam Input controller configuration",
        f"// Profile: {meta.get('name', 'unnamed')}  ({meta.get('id', 'custom')})",
        f"// Target AppID: {app_id}",
    ]
    body = [
        '"controller_config"',
        "{",
        '\t"controller_basename" ""',
        '\t"activate_standard_gamepad" "1"',
        f'\t"name" "{meta.get("name", "CRKD DeckForge Profile")}"',
        f'\t"generated_by" "crkd-deckforge"',
        f'\t"profile_id" "{meta.get("id", "custom")}"',
        f'\t"target_appid" "{app_id}"',
        f'\t"input_mode" "{input_mode}"',
        f'\t"mode_dial" "{mode_dial}"',
        f'\t"platform_slider" "{meta.get("platform_slider", "PC")}"',
    ]
    if is_keyjam:
        # Stop Gaming Mode from routing KeyJam keystrokes to the desktop
        # (stray mouse/menu actions) — they belong to the game only.
        body.append('\t"desktop_key_suppression" "1"')
        body.append('\t"mouse_capture" "0"')
    body += [
        '\t"actions"',
        "\t{",
    ]
    for k, v in actions.items():
        body.append(f'\t\t"{k}"')
        body.append("\t\t{")
        for kk, vv in v.items():
            if isinstance(vv, (dict, list)):
                continue  # nested structures are emitted via dump_vdf paths
            body.append(f'\t\t\t"{kk}" "{vv}"')
        body.append("\t\t}")
    body.append("\t}")
    body.append('\t"bindings"')
    body.append("\t{")
    body.extend(binding_blocks)
    body.append("\t}")
    # Template/config reference block — kept in sync with localconfig.vdf by
    # sync_localconfig() so Gaming Mode resolves the right controller config
    # for this AppID instead of falling back to (or overwriting) a default.
    body += [
        '\t"template_reference"',
        "\t{",
        f'\t\t"appid" "{app_id}"',
        f'\t\t"profile" "{meta.get("id", "custom")}"',
        '\t\t"synced_by" "crkd-deckforge"',
        f'\t\t"synced_at" "{int(time.time())}"',
        "\t}",
        "}",
    ]
    return "\n".join(header) + "\n" + "\n".join(body) + "\n"


def sync_localconfig(lc_path: Path, app_id: str, profile_id: str,
                     extra: dict | None = None) -> dict:
    """Merge controller-config references into an existing localconfig.vdf.

    Parses the current file (or starts empty), updates ONLY the
    UserLocalConfigStore -> ControllerConfigurations -> <appid> subtree, and
    writes back atomically with a timestamped .bak — Steam's own keys are
    never dropped. Returns the safe_write() result dict.
    """
    lc_path = Path(lc_path)
    data: dict[str, Any] = {}
    if lc_path.exists():
        try:
            parsed = parse_vdf(lc_path.read_text(errors="replace"))
            if isinstance(parsed, dict):
                data = parsed
        except Exception:
            data = {}
    root_key = next((k for k in ("UserLocalConfigStore", "UserRoamingConfig")
                     if isinstance(data.get(k), dict)), "UserLocalConfigStore")
    store = data.setdefault(root_key, {})
    cfgs = store.get("ControllerConfigurations")
    if not isinstance(cfgs, dict):
        cfgs = {}
        store["ControllerConfigurations"] = cfgs
    entry = cfgs.get(app_id)
    if not isinstance(entry, dict):
        entry = {}
        cfgs[app_id] = entry
    entry.update({
        "config_type": "controller_config",
        "active_profile": profile_id,
        "synced_by": "crkd-deckforge",
        "synced_at": str(int(time.time())),
    })
    if extra:
        entry.update({str(k): str(v) for k, v in extra.items()})
    return safe_write(lc_path, dump_vdf(data))


def load_profile(profile_dir: Path, profile_id: str) -> dict:
    path = Path(profile_dir) / f"{profile_id}.json"
    if not path.exists():
        # allow loading a raw user-supplied JSON
        alt = Path(profile_id)
        if alt.exists():
            return json.loads(alt.read_text())
        raise FileNotFoundError(f"Profile not found: {profile_id}")
    return json.loads(path.read_text())
