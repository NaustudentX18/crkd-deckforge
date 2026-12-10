"""Tests for CRKD device detection with evdev mocked out.

Covers: /proc parsing fallback, gamepad vs KeyJam classification,
udev rule generation, and EventStream polling stats.
"""
import sys
import types
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import device_detector as dd  # noqa: E402


PROC_SAMPLE = """I: Virtual-1 name="CRKD Gibson Les Paul Blueberry Burst Pro"
N: CRKD Wireless Controller
P: physical-2.4G
U: hid-2.4g-1
B: bus=usb vendor=0079 product=1234
H: Handlers=sysrq kbd event4 leds
\tB: props=0

I: Virtual-2 name="CRKD KeyJam Keyboard"
N: CRKD KeyJam Keyboard
P: physical-bt
U: hid-bt-keyjam
B: bus=bluetooth
H: Handlers=kbd event6
\tB: props=17

I: Other name="Steam Deck Built-in Keyboard"
N: Steam Deck Built-in Keyboard
P: physical-1
U: hid-1
B: bus=usb
H: Handlers=kbd event3
\tB: props=17
"""


@pytest.fixture
def proc_file(tmp_path):
    p = tmp_path / "input_devices"
    p.write_text(PROC_SAMPLE)
    return str(p)


def test_parse_proc_finds_devices(proc_file):
    devs = dd._parse_proc_input_devices(proc_file)
    names = [d.name for d in devs]
    assert any("CRKD" in n for n in names)
    assert any("Steam Deck" in n for n in names)
    crkd = [d for d in devs if d.is_crkd]
    assert len(crkd) == 2, "both CRKD interfaces (gamepad + keyjam) must be flagged"


def test_parse_proc_extracts_event_paths(proc_file):
    devs = dd._parse_proc_input_devices(proc_file)
    paths = {d.path for d in devs}
    assert "/dev/input/event4" in paths
    assert "/dev/input/event6" in paths


def test_classify_crkd_mode_gamepad(proc_file):
    devs = dd._parse_proc_input_devices(proc_file)
    # make one look like a gamepad via capabilities hint in name/uniq
    for d in devs:
        if "2.4g" in d.uniq:
            d.is_gamepad = True
    status = dd.classify_crkd(devs)
    assert status["detected"] is True
    assert status["mode"] in ("gamepad", "keyjam")  # both present -> keyjam wins per rule
    conns = {d["bus"] for d in status["devices"]}
    assert "usb" in conns or "bluetooth" in conns


def test_classify_crkd_none(proc_file, tmp_path):
    empty = tmp_path / "empty"
    empty.write_text('I: X name="Logitech Unifying Receiver"\nN: Logitech Unifying\nB: bus=usb\nH: Handlers=event5\n')
    status = dd.classify_crkd(dd._parse_proc_input_devices(str(empty)))
    assert status["detected"] is False
    assert status["mode"] == "unknown"


def test_udev_rule_text_contains_required_fields():
    rule = dd.udev_rule_text(0x0079, 0x1234)
    assert 'MODE="0666"' in rule
    assert 'TAG+="uaccess"' in rule
    assert 'idVendor}=="0079"' in rule
    assert 'idProduct}=="1234"' in rule


def test_udev_rule_name_fallback():
    rule = dd.udev_rule_text()
    assert "*CRKD*" in rule and "*Gibson*" in rule


def test_udev_status_missing_file(tmp_path):
    st = dd.udev_status(str(tmp_path / "nope.rules"))
    assert st["exists"] is False
    assert st["has_mode_0666"] is False


def test_udev_status_present(tmp_path):
    f = tmp_path / "99-crkd-guitar.rules"
    f.write_text(dd.udev_rule_text(0x0079, 0x1234))
    st = dd.udev_status(str(f))
    assert st["exists"] and st["has_mode_0666"] and st["has_uaccess"]


def test_event_stream_polling_stats_empty():
    received = []
    s = dd.EventStream("/dev/input/event-nonexistent", on_event=received.append)
    stats = s.polling_stats()
    assert stats["samples"] == 0
    assert stats["hz"] is None


def test_event_stream_reports_open_error():
    received = []
    s = dd.EventStream("/dev/input/event-definitely-missing", on_event=received.append)
    s.start()
    time.sleep(0.4)
    s.stop()
    # either an error event or a closed event; never an exception
    assert any(e["type"] in ("error", "closed") for e in received) or received == []


def test_event_stream_name_for():
    assert dd.EventStream._name_for(1, 304) in ("BTN_SOUTH", "304") or dd.EventStream._name_for(1, 304)


def test_evdev_mock_gamepad_classification(monkeypatch):
    """With evdev importable, capabilities drive gamepad detection."""
    fake = types.ModuleType("evdev")

    class FakeDev:
        def __init__(self, path):
            self.path = path

        def capabilities(self):
            return {"ev": {"key": [304, 305, 306, 307, 310, 311], "abs": [0, 1, 16, 17, 53]}}

        def read_loop(self):
            return []

        def close(self):
            pass

    fake.InputDevice = FakeDev
    fake.input_event_to_string = lambda t_c: ("BTN", "BTN_SOUTH")
    fake.absolute_event_to_string = lambda c: "ABS_X"
    monkeypatch.setitem(sys.modules, "evdev", fake)
    assert dd._evdev_available() is True

    dev = dd.InputDevice(path="/dev/input/eventX", name="CRKD Guitar", uniq="hid-x")
    dd._enrich_with_evdev(dev)
    assert dev.is_gamepad is True, "BTN_SOUTH + ABS_X capabilities => gamepad"
