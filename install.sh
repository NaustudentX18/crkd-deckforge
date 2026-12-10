#!/usr/bin/env bash
# CRKD DeckForge — automated SteamOS installer.
# Everything lands under /home/deck (read-only root friendly).
set -euo pipefail

APP_DIR="${DECKFORGE_DIR:-$HOME/crkd-deckforge}"
PORT="${DECKFORGE_PORT:-8765}"
VENV="$APP_DIR/.venv"
SERVICE="$HOME/.config/systemd/user/crkd-deckforge.service"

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

# 3. frontend build (optional — needs node)
if command -v npm >/dev/null; then
  echo "==> building frontend"
  (cd frontend && npm install --no-audit --no-fund >/dev/null 2>&1 && npm run build) \
    || echo "    frontend build skipped (offline? UI unavailable, API still works)"
else
  echo "    npm not found — skipping frontend build (API-only mode)"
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

# 5. optional udev rule
read -r -p "==> Install udev permission rule for CRKD guitar? [y/N] " ans || ans=n
if [[ "${ans,,}" == "y" ]]; then
  sudo install -Dm644 /dev/stdin /etc/udev/rules.d/99-crkd-guitar.rules <<'EOF' || echo "    udev install needs sudo — rerun as deck or apply manually"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="*CRKD*", MODE="0666", TAG+="uaccess"
SUBSYSTEM=="input", KERNEL=="event*", ATTRS{name}=="*Gibson*", MODE="0666", TAG+="uaccess"
EOF
  sudo udevadm control --reload-rules && sudo udevadm trigger || true
fi

# 6. optional Decky symlink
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
