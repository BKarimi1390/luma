#!/bin/sh
set -eu
cd "$(dirname "$0")"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
install -Dm755 Luma "$data/luma/Luma"
install -Dm644 luma.png "$data/icons/hicolor/512x512/apps/luma.png"
install -Dm644 luma.png "$data/pixmaps/luma.png"
mkdir -p "$data/applications"
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Luma' "Exec=\"$data/luma/Luma\"" "Icon=$data/luma/luma.png" 'Terminal=false' 'StartupWMClass=Luma' 'Categories=AudioVideo;Audio;Player;' > "$data/applications/luma.desktop"
install -m644 luma.png "$data/luma/luma.png"
chmod 644 "$data/applications/luma.desktop"
if command -v update-desktop-database >/dev/null; then update-desktop-database "$data/applications" || true; fi
echo 'Luma is now available in your application menu.'
