"""Unit tests for the VDF generator: syntax validity, round-trip, backup integrity."""
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

import vdf_generator as vg  # noqa: E402


SAMPLE = {
    "controller_config": {
        "controller_basename": "",
        "activate_standard_gamepad": "1",
        "bindings": {
            "binding": {
                "source": "BTN_SOUTH",
                "output": "button_south",
            },
            "active_origin": "0",
        },
    }
}


def test_dump_vdf_produces_valid_syntax():
    text = vg.dump_vdf(SAMPLE)
    assert '"controller_config"' in text
    assert '"activate_standard_gamepad" "1"' in text
    # every quoted key must eventually close: brace balance
    assert text.count("{") == text.count("}"), "unbalanced braces in generated VDF"


def test_round_trip_keyed():
    text = vg.dump_vdf(SAMPLE)
    parsed = vg.parse_vdf(text)
    cc = parsed["controller_config"]
    assert cc["activate_standard_gamepad"] == "1"
    assert cc["bindings"]["binding"]["source"] == "BTN_SOUTH"


def test_round_trip_indexed():
    data = {"root": {"item": {"1": {"a": "x"}, "2": {"a": "y"}}}}
    text = vg.dump_vdf(data)
    parsed = vg.parse_vdf(text)
    assert parsed["root"]["item"]["1"]["a"] == "x"
    assert parsed["root"]["item"]["2"]["a"] == "y"


def test_escaping():
    data = {"k": {"msg": 'say "hi"\\now'}}
    text = vg.dump_vdf(data)
    parsed = vg.parse_vdf(text)
    assert parsed["k"]["msg"] == 'say "hi"\\now'


def test_comments_and_crlf_tolerated():
    text = '// header comment\r\n"root"\r\n{\r\n  "a" "1" # trailing\r\n}\r\n'
    parsed = vg.parse_vdf(text)
    assert parsed["root"]["a"] == "1"


def test_safe_write_creates_backup_and_content(tmp_path):
    target = tmp_path / "config" / "4452700" / "profile.vdf"
    r1 = vg.safe_write(target, "first")
    assert r1["backup"] is None
    assert target.read_text() == "first"
    time.sleep(1.1)  # ensure distinct timestamp
    r2 = vg.safe_write(target, "second")
    assert target.read_text() == "second"
    assert r2["backup"] is not None
    backup = Path(r2["backup"])
    assert backup.exists()
    assert backup.read_text() == "first", "backup must preserve the previous content"


def test_safe_write_atomic_no_partial(tmp_path):
    target = tmp_path / "p.vdf"
    vg.safe_write(target, "x" * 10000)
    assert target.read_text() == "x" * 10000
    assert not list(tmp_path.glob(".vdf-*.tmp")), "temp file must not linger"


def test_list_backups(tmp_path):
    target = tmp_path / "p.vdf"
    for i in range(3):
        vg.safe_write(target, f"v{i}")
        time.sleep(1.05)
    backups = vg.list_backups(tmp_path)
    assert len(backups) == 2  # first write had nothing to back up
    assert all(b["name"].endswith(("bak",)) or ".bak-" in b["name"] for b in backups)
    # newest first
    assert backups[0]["mtime"] >= backups[1]["mtime"]


def test_build_controller_config_vdf_from_profiles():
    profile_dir = Path(__file__).resolve().parents[1] / "backend" / "profiles"
    for pid in ("stage_tour_4452700", "keyjam_mode9", "standard_xinput"):
        prof = vg.load_profile(profile_dir, pid)
        text = vg.build_controller_config_vdf(prof, prof["meta"].get("target_appid", "0"))
        assert text.count("{") == text.count("}"), f"{pid}: unbalanced braces"
        parsed = vg.parse_vdf(text)
        assert "controller_config" in parsed
        cc = parsed["controller_config"]
        assert cc["profile_id"] == pid
        assert cc["activate_standard_gamepad"] == "1"
        # bindings made it through — indexed form ("1", "2", ...) so every
        # binding survives VDF parsing (duplicate same-name keys collapse)
        bindings = json_bindings(cc)
        indexed = [k for k in bindings if k.isdigit()]
        assert indexed, f"{pid}: indexed bindings missing (got {list(bindings)[:5]})"
        first = bindings[indexed[0]]
        assert "source" in first and "output" in first, f"{pid}: binding entry incomplete"


def json_bindings(cc: dict):
    b = cc.get("bindings", {})
    return b if isinstance(b, dict) else {}


def test_load_profile_missing_raises():
    with pytest.raises(FileNotFoundError):
        vg.load_profile(Path("/nonexistent"), "nope")
