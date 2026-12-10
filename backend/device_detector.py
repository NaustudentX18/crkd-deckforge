"""CRKD Gibson Les Paul Blueberry Burst Pro detection for SteamOS.

Layered detection strategy (works in all environments):
  1. ``evdev``  — full capability introspection + event streaming (preferred).
  2. ``pyudev`` — USB descriptors (vendor/product id, bus type: dongle vs BT).
  3. ``/proc/bus/input/devices`` — dependency-free fallback so the scanner
     still works on a stock Steam Deck before any pip install completes.

Detection is strictly passive: devices are never grabbed, so Steam Input and
running games keep exclusive access to the controller.
"""
from __future__ import annotations

import asyncio
import os
import re
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

# CRKD / Gibson product name fragments (lowercased substring match)
CRKD_NAME_TOKENS = ("crkd", "gibson", "les paul", "lespaul", "blueberry", "epiphone")

# Known USB vendor ids (add yours after `lsusb` if CRKD ships a new revision).
# These are heuristics, not ground truth — name matching is the primary signal.
KNOWN_VENDORS: dict[int, str] = {
    0x0079: "CRKD/Gibson (provisional)",
    0x1bad: "Harmonix (compat reference)",
}

GAMEPAD_HINT_KEYS = {
    "BTN_GAMEPAD", "BTN_SOUTH", "BTN_EAST", "BTN_NORTH", "BTN_WEST",
    "BTN_TL", "BTN_TR", "BTN_THUMBL", "BTN_THUMBR", "BTN_START", "BTN_SELECT",
    "BTN_MODE", "BTN_DPAD_UP", "BTN_DPAD_DOWN", "BTN_DPAD_LEFT", "BTN_DPAD_RIGHT",
}
KEYBOARD_HINT_KEYS = {"KEY_A", "KEY_B", "KEY_C", "KEY_D", "KEY_E", "KEY_F",
                      "KEY_G", "KEY_Q", "KEY_W", "KEY_S", "KEY_SPACE", "KEY_ENTER"}
AXIS_HINTS = {"ABS_X", "ABS_Y", "ABS_RX", "ABS_RY", "ABS_HAT0X", "ABS_HAT0Y",
              "ABS_Z", "ABS_RZ", "ABS_WHEEL", "ABS_GAS", "ABS_BRAKE"}


@dataclass
class InputDevice:
    path: str
    name: str = ""
    phys: str = ""
    uniq: str = ""
    sysname: str = ""
    vid: int | None = None
    pid: int | None = None
    bus: str = ""
    is_gamepad: bool = False
    is_keyboard: bool = False
    is_mouse: bool = False
    capabilities: dict[str, list[str]] = field(default_factory=dict)

    @property
    def is_crkd(self) -> bool:
        hay = f"{self.name} {self.uniq} {self.phys}".lower()
        if any(t in hay for t in CRKD_NAME_TOKENS):
            return True
        if self.vid is not None and self.vid in KNOWN_VENDORS:
            return True
        return False

    def to_dict(self) -> dict:
        return {
            "path": self.path, "name": self.name, "phys": self.phys,
            "uniq": self.uniq, "sysname": self.sysname,
            "vid": f"0x{self.vid:04x}" if self.vid is not None else None,
            "pid": f"0x{self.pid:04x}" if self.pid is not None else None,
            "bus": self.bus, "is_gamepad": self.is_gamepad,
            "is_keyboard": self.is_keyboard, "is_mouse": self.is_mouse,
            "is_crkd": self.is_crkd, "capabilities": self.capabilities,
        }


def _evdev_available() -> bool:
    try:
        import evdev  # noqa: F401
        return True
    except Exception:
        return False


def _field(line: str, prefix: str) -> str:
    """Extract the value of an /proc/bus/input/devices field line.

    Handles both `N: Name="foo"` and bare `N: foo` forms.
    """
    s = line[len(prefix):].strip()
    if "=" in s:
        s = s.split("=", 1)[1].strip()
    return s.strip('"').strip("'")


def _parse_proc_input_devices(path: str = "/proc/bus/input/devices") -> list[InputDevice]:
    """Dependency-free enumeration from the kernel's input registry."""
    p = Path(path)
    if not p.exists():
        return []
    text = p.read_text(errors="replace")
    devices: list[InputDevice] = []
    for block in re.split(r"\n\s*\n|\n(?=I: )", text):
        if not block.strip():
            continue
        if not block.startswith("I: "):
            block = "I: " + block
        dev = InputDevice(path="")
        for line in block.splitlines():
            line = line.strip()
            if line.startswith("I: "):
                m = re.match(r'I:\s+([^\s]+)', line)
                dev.sysname = m.group(1) if m else ""
                dev.path = f"/dev/input/{dev.sysname}" if dev.sysname and dev.sysname.startswith("event") else ""
            elif line.startswith("N: "):
                dev.name = _field(line, "N: ")
            elif line.startswith("P: "):
                dev.phys = _field(line, "P: ")
            elif line.startswith("U: "):
                dev.uniq = _field(line, "U: ")
            elif line.startswith("B: "):
                for kv in line[3:].split():
                    if "=" in kv:
                        k, _, v = kv.partition("=")
                        if k in ("type", "bus"):
                            if v.startswith("0x"):
                                # kernel bus type bitmask: 0x03/0x13 = USB, 0x05/0x15 = Bluetooth
                                dev.bus = {"0x03": "usb", "0x13": "usb", "0x05": "bluetooth", "0x15": "bluetooth"}.get(v.lower(), v)
                            else:
                                dev.bus = v
            elif line.startswith("H: "):
                m = re.search(r"event(\d+)", line)
                if m:
                    dev.path = f"/dev/input/event{m.group(1)}"
        hay = f"{dev.name} {dev.uniq}".lower()
        dev.is_keyboard = "keyboard" in hay
        dev.is_mouse = "mouse" in hay
        if any(t in hay for t in ("gamepad", "xbox", "wireless controller", "joystick")):
            dev.is_gamepad = True
        devices.append(dev)
    return devices


def _enrich_with_evdev(dev: InputDevice) -> None:
    try:
        import evdev  # type: ignore
        d = evdev.InputDevice(dev.path)
        caps = d.capabilities().get("ev", {})
        dev.capabilities = {k: [str(x) for x in v] for k, v in caps.items()}
        abs_names = {evdev.absolute_event_to_string(c) if hasattr(evdev, "absolute_event_to_string") else str(c)
                     for c in caps.get("abs", [])}
        key_names = {evdev.input_event_to_string(c)[1] if hasattr(evdev, "input_event_to_string") else str(c)
                     for c in caps.get("key", [])}
        if any(a in AXIS_HINTS for a in abs_names) or any(k in GAMEPAD_HINT_KEYS for k in key_names):
            dev.is_gamepad = True
        if any(k in KEYBOARD_HINT_KEYS for k in key_names) and not dev.is_gamepad:
            dev.is_keyboard = True
        if any("REL" in a for a in abs_names) or (dev.is_keyboard is False and any(k.startswith("BTN_LEFT") for k in key_names)):
            dev.is_mouse = True
        try:
            d.close()
        except Exception:
            pass
    except Exception:
        pass


def _enrich_with_pyudev(dev: InputDevice) -> None:
    try:
        import pyudev  # type: ignore
        ctx = pyudev.Context()
        for d in ctx.list_devices(subsystem="input"):
            if d.device_path and os.path.basename(d.device_path) == os.path.basename(dev.path):
                node = d
                for _ in range(4):
                    p = node.find_parent("usb") if hasattr(node, "find_parent") else None
                    if p is None:
                        break
                    raw_vid = p.get("ID_VENDOR_ID")
                    raw_pid = p.get("ID_MODEL_ID")
                    if raw_vid:
                        dev.vid = int(raw_vid, 16)
                    if raw_pid:
                        dev.pid = int(raw_pid, 16)
                    dev.bus = p.get("BUS") or dev.bus
                    node = p
                break
    except Exception:
        pass


def group_composite_devices(devices: list[InputDevice]) -> dict[str, list[InputDevice]]:
    """Group event nodes that belong to the same physical device.

    Multi-interface modes (Mode 9 KeyJam exposes separate keyboard + mouse/
    analog nodes; 1000Hz dongle / USB-C / Bluetooth each enumerate as several
    event* nodes) share the same kernel `phys` path (e.g.
    `usb-0079:00/0079:1234 iface0`) or the same `uniq` id. Grouping by phys
    first, then uniq, then USB topology (vid:pid) lets the UI treat them as
    one controller instead of N unrelated devices.
    """
    groups: dict[str, list[InputDevice]] = {}
    for d in devices:
        key = d.phys or d.uniq
        if not key and d.vid is not None:
            key = f"usb:{d.vid:04x}:{d.pid:04x}"
        if not key:
            key = d.path or d.name or "unknown"
        groups.setdefault(key, []).append(d)
    return groups


def list_devices() -> list[InputDevice]:
    """Return all input devices, enriched as far as the environment allows."""
    devs = _parse_proc_input_devices()
    if not devs:
        try:
            import glob
            devs = [InputDevice(path=p) for p in sorted(glob.glob("/dev/input/event*"))]
        except Exception:
            devs = []
    for d in devs:
        if _evdev_available():
            _enrich_with_evdev(d)
        else:
            _enrich_with_pyudev(d)
    return devs


def classify_crkd(devices: list[InputDevice]) -> dict[str, Any]:
    """Summarize CRKD controller state: connection type + mode (gamepad vs KeyJam).

    Also reports composite grouping: multi-interface modes (Mode 9 KeyJam
    keyboard+mouse nodes, 1000Hz dongle, USB-C, Bluetooth) that share a
    physical device path are grouped so the UI shows one controller, not
    several stray devices.
    """
    crkd = [d for d in devices if d.is_crkd]
    gamepads = [d for d in crkd if d.is_gamepad and not d.is_keyboard]
    keyboards = [d for d in crkd if d.is_keyboard]
    mice = [d for d in crkd if d.is_mouse and not d.is_keyboard]
    dongle = any(d.bus in ("usb", "host") and "dongle" in (d.phys + d.name).lower() for d in crkd) or \
             any("2.4" in d.name for d in crkd)
    bluetooth = any(d.bus == "bluetooth" or "bluetooth" in d.name.lower() for d in crkd)
    wired = any(d.bus == "usb" and not bluetooth and not dongle for d in crkd)
    groups = group_composite_devices(crkd)
    return {
        "detected": bool(crkd),
        "devices": [d.to_dict() for d in crkd],
        "mode": "keyjam" if (keyboards or mice) and not gamepads else "gamepad" if gamepads else "unknown",
        "gamepad_devices": [d.to_dict() for d in gamepads],
        "keyjam_devices": [d.to_dict() for d in keyboards + mice],
        "connection": "bluetooth" if bluetooth else "2.4ghz-dongle" if dongle else "wired" if wired else "unknown",
        "composite_groups": [
            {"key": k, "interfaces": [d.to_dict() for d in v], "count": len(v)}
            for k, v in groups.items()
        ],
        "polling_note": "Use /api/polling to measure live rate; 1000Hz dongle/wired, BT typically 125Hz.",
    }


class EventStream:
    """Non-blocking evdev reader that fans events out to callbacks.

    IMPORTANT: never calls device.grab() — Steam Input and games must keep
    input ownership. This is a passive observer only.
    """

    def __init__(self, path: str, on_event: Callable[[dict], None], sample_hz: int | None = None):
        self.path = path
        self.on_event = on_event
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._counts: dict[str, int] = {}
        self._last_ts: float = 0.0
        self._intervals: list[float] = []
        self._sample_hz = sample_hz

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        try:
            import evdev  # type: ignore
            dev = evdev.InputDevice(self.path)
        except Exception as exc:
            self.on_event({"type": "error", "error": f"cannot open {self.path}: {exc}"})
            return
        try:
            while not self._stop.is_set():
                try:
                    for ev in dev.read_loop():
                        if self._stop.is_set():
                            break
                        now = time.monotonic()
                        if self._last_ts:
                            self._intervals.append((now - self._last_ts) * 1000)
                            if len(self._intervals) > 200:
                                self._intervals = self._intervals[-100:]
                        self._last_ts = now
                        key = getattr(ev, "type", None)
                        code = getattr(ev, "code", None)
                        val = getattr(ev, "value", None)
                        tname = {1: "key", 2: "rel", 3: "abs", 4: "misc", 5: "syn"}.get(key, "other")
                        name = self._name_for(key, code)
                        self._counts[name] = self._counts.get(name, 0) + 1
                        self.on_event({
                            "type": tname, "code": int(code) if code is not None else None,
                            "value": int(val) if val is not None else None,
                            "name": name, "ts": ev.ts if hasattr(ev, "ts") else now,
                        })
                        if len(self._intervals) >= 50:
                            break  # re-check stop flag periodically
                except OSError:
                    break
        finally:
            try:
                dev.close()
            except Exception:
                pass
            self.on_event({"type": "closed"})

    @staticmethod
    def _name_for(typ: Any, code: Any) -> str:
        try:
            import evdev  # type: ignore
            if typ == 1:
                return evdev.input_event_to_string((typ, code))[1] if hasattr(evdev, "input_event_to_string") else str(code)
        except Exception:
            pass
        return str(code)

    def polling_stats(self) -> dict:
        if not self._intervals:
            return {"hz": None, "samples": 0}
        avg = sum(self._intervals) / len(self._intervals)
        hz = 1000.0 / avg if avg > 0 else None
        return {"hz": round(hz, 1) if hz else None, "samples": len(self._intervals),
                "avg_interval_ms": round(avg, 3)}


async def async_read_loop(path: str, on_event: Callable[[dict], None],
                          stop: asyncio.Event | None = None) -> None:
    """Non-blocking asyncio reader over /dev/input/event*.

    Uses evdev's async fd integration (loop.add_reader) so the event loop —
    and therefore the WebSocket server and Gaming Mode's own input path —
    are never blocked. The device is opened in passive observe mode only:
    grab() is NEVER called, so Steam Input and running games (Stage Tour,
    Clone Hero, YARG) keep exclusive ownership of the controller.

    `on_event` is invoked synchronously with plain dicts (thread-safe: this
    runs on the loop thread, so no marshalling is needed).
    """
    import evdev  # type: ignore
    loop = asyncio.get_running_loop()
    stop = stop or asyncio.Event()
    dev = evdev.InputDevice(path)
    # Passive read only — deliberately no dev.grab(): grabbing here would
    # steal input from Stage Tour / the active game.
    fd = dev.fd
    intervals: list[float] = []
    last_ts = 0.0

    def _readable() -> None:
        nonlocal last_ts
        try:
            for ev in dev.read():
                now = time.monotonic()
                if last_ts:
                    intervals.append((now - last_ts) * 1000)
                    if len(intervals) > 200:
                        del intervals[:-100]
                last_ts = now
                key = getattr(ev, "type", None)
                code = getattr(ev, "code", None)
                val = getattr(ev, "value", None)
                tname = {1: "key", 2: "axis", 3: "abs", 4: "misc", 5: "syn"}.get(key, "other")
                on_event({
                    "type": tname,
                    "code": int(code) if code is not None else None,
                    "value": int(val) if val is not None else None,
                    "name": EventStream._name_for(key, code),
                    "ts": getattr(ev, "ts", now),
                })
        except OSError:
            loop.remove_reader(fd)
            if not stop.is_set():
                on_event({"type": "closed"})
            stop.set()

    loop.add_reader(fd, _readable)
    try:
        await stop.wait()
    finally:
        try:
            loop.remove_reader(fd)
        except (ValueError, KeyError):
            pass
        try:
            dev.close()
        except Exception:
            pass
        on_event({"type": "closed"})


_UDEV_RULE = """# CRKD DeckForge — SteamOS input permissions for the CRKD Gibson Les Paul
# Blueberry Burst Pro (dongle / wired USB-C / Bluetooth HID).
# Install location: /etc/udev/rules.d/99-crkd-guitar.rules  (read-only root:
# apply with `sudo udevadm control --reload` — persists across reboots on
# SteamOS only if written to a writable overlay; install.sh handles this).
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{{idVendor}}=="{vid}", ATTRS{{idProduct}}=="{pid}", MODE="0666", TAG+="uaccess"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{{name}}=="*CRKD*", MODE="0666", TAG+="uaccess"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{{name}}=="*Gibson*", MODE="0666", TAG+="uaccess"
"""


def udev_rule_text(vid: int | None = None, pid: int | None = None) -> str:
    if vid is not None and pid is not None:
        return _UDEV_RULE.format(vid=f"{vid:04x}", pid=f"{pid:04x}")
    return _UDEV_RULE.format(vid="ffff", pid="ffff")  # name-match-only variant


def udev_status(rules_path: str = "/etc/udev/rules.d/99-crkd-guitar.rules") -> dict:
    p = Path(rules_path)
    exists = p.exists()
    content = p.read_text(errors="replace") if exists else ""
    return {
        "path": rules_path,
        "exists": exists,
        "has_mode_0666": 'MODE="0666"' in content,
        "has_uaccess": 'TAG+="uaccess"' in content,
        "content": content,
        "fix_command": "sudo tee /etc/udev/rules.d/99-crkd-guitar.rules > /dev/null << 'EOF'\n<rule text>\nEOF\nsudo udevadm control --reload-rules && sudo udevadm trigger",
    }
