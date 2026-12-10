#!/usr/bin/env bash
# CRKD DeckForge — automated SteamOS installer.
# Everything lands under /home/deck (read-only root friendly).
set -euo pipefail

APP_DIR="${DECKFORGE_DIR:-$HOME/crkd-deckforge}"
VENV="$APP_DIR/.venv"
SERVICE="$HOME/.config/systemd/user/crkd-deckforge.service"
STATE_DIR="${DECKFORGE_STATE:-$HOME/.local/share/crkd-deckforge}"

# Port allocation: DECKFORGE_PORT wins; otherwise prefer 8765 and fall back
# to 8766 when something already listens there (e.g. an existing DeckForge
# Input Studio instance). Never runs steamos-readonly disable — the rootfs
# stays read-only and only user-writable paths are touched.
port_in_use() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1 && { exec 3>&- 3<&-; return 0; }
  return 1
}
if [[ -n "${DECKFORGE_PORT:-}" ]]; then
  PORT="$DECKFORGE_PORT"
elif port_in_use 8765; then
  PORT=8766
  echo "==> port 8765 is in use (existing DeckForge Input Studio?) — using $PORT instead"
else
  PORT=8765
fi

echo "==> CRKD DeckForge installer"
echo "    app dir : $APP_DIR"
echo "    port    : $PORT"

# 1. locate repo (assume script sits in repo root)
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ "$SRC_DIR" != "$APP_DIR" ]]; then
  echo "==> copying sources to $APP_DIR"
  mkdir -p "$APP_DIR"
  rsync -a --exclude '.venv' --exclude 'node_modules' --exclude '.git' "$SRC_DIR/" "$APP_DIR/"
fi
cd "$APP_DIR"

# 2. python venv
if ! command -v python3 >/dev/null; then
  echo "!! python3 not found — install it first (Desktop Mode: sudo pacman -S python)" >&2
  exit 1
fi
if [[ ! -x "$VENV/bin/python" ]]; then
  echo "==> creating venv"
  python3 -m venv "$VENV"
fi
"$VENV/bin/pip" install --upgrade pip >/dev/null
echo "==> installing backend deps"
"$VENV/bin/pip" install -r backend/requirements.txt

# evdev needs libevdev; try pacman if available, else warn
if ! "$VENV/bin/python" -c "import evdev" 2>/dev/null; then
  if command -v sudo >/dev/null && sudo -n pacman -S --noconfirm libevdev >/dev/null 2>&1; then
    echo "    installed libevdev via pacman"
  else
    echo "    note: python-evdev missing (running without kernel event streaming)."
    echo "          On SteamOS run in Desktop Mode:  ujust pacman-install libevdev"
  fi
fi

# 3. frontend build (optional — needs node). The repo ships a prebuilt
# dist/ so stock Decks (no Node) still get the full UI.
if command -v npm >/dev/null; then
  echo "==> building frontend"
  (cd frontend && npm install --no-audit --no-fund >/dev/null 2>&1 && npm run build) \
    || echo "    frontend build skipped — using prebuilt dist/ if present"
elif [[ -f frontend/dist/index.html ]]; then
  echo "    npm not found — using prebuilt frontend/dist/ (UI available)"
else
  echo "    npm not found and no prebuilt dist/ — API-only mode"
fi

# 4. systemd user service
echo "==> installing systemd user service"
mkdir -p "$HOME/.config/systemd/user"
cat > "$SERVICE" <<EOF
[Unit]
Description=CRKD DeckForge (guitar config + Steam Input .vdf generator)
After=default.target

[Service]
Type=simple
WorkingDirectory=$APP_DIR/backend
ExecStart=$VENV/bin/uvicorn main:app --host 127.0.0.1 --port $PORT
Restart=on-failure
RestartSec=2

[Install]
WantedBy=default.target
EOF
systemctl --user daemon-reload
systemctl --user enable --now crkd-deckforge.service || \
  echo "    could not enable service — start manually: $VENV/bin/uvicorn main:app --port $PORT"

# 5. optional udev rule (written via sudo tee; rootfs stays read-only apart
# from this one sudo-managed file — steamos-readonly is NEVER disabled)
read -r -p "==> Install udev permission rule for CRKD guitar? [y/N] " ans || ans=n
if [[ "${ans,,}" == "y" ]]; then
  sudo tee /etc/udev/rules.d/99-crkd-guitar.rules >/dev/null <<'EOF' || echo "    udev install needs sudo — rerun as deck or apply manually"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="*CRKD*", MODE="0666", TAG+="uaccess"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="*Gibson*", MODE="0666", TAG+="uaccess"
EOF
  sudo udevadm control --reload-rules && sudo udevadm trigger || true
fi

# 6. publish the chosen port so the Decky plugin shim can find the backend
mkdir -p "$STATE_DIR"
printf '{"port": %s}\n' "$PORT" > "$STATE_DIR/backend_port.json"
echo "    port published to $STATE_DIR/backend_port.json"

# 7. optional Decky symlink
if [[ -d "$HOME/homebrew/plugins" ]]; then
  read -r -p "==> Link Decky plugin into homebrew? [y/N] " ans2 || ans2=n
  if [[ "${ans2,,}" == "y" ]]; then
    ln -sfn "$APP_DIR/decky-plugin" "$HOME/homebrew/plugins/CRKDDeckForge"
    echo "    linked. Restart Decky from Gaming Mode to load it."
  fi
fi

echo
echo "==> Done. DeckForge is live at http://127.0.0.1:$PORT"
echo "    Open it from Steam's built-in browser or Desktop Mode browser."
