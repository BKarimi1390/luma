#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
dest="$PWD/website/downloads"
mkdir -p "$dest"
temp=$(mktemp -d)
cp native/desktop/main.go native/desktop/install-linux.sh "$temp"
cp -R native/desktop/icons "$temp"
cp -R dist "$temp/web"
cd "$temp"
sed -i 's|</body>|<script src="/alive.js"></script></body>|' web/index.html
echo "setInterval(()=>fetch('/alive').catch(()=>{}),20000)" >web/alive.js
export GOARCH=amd64 CGO_ENABLED=0
GOOS=linux go build -buildvcs=false -trimpath -ldflags="-s -w" -o Luma main.go
cp icons/512.png luma.png
chmod 755 install-linux.sh
zip -q "$dest/Luma-Linux-x64.zip" Luma luma.png install-linux.sh
rsrc -arch amd64 -ico web/favicon.ico -o icon_windows_amd64.syso
printf 'module luma\n\ngo 1.24\n' >go.mod
GOOS=windows go build -buildvcs=false -trimpath -ldflags="-s -w -H windowsgui" -o Luma.exe .
zip -q "$dest/Luma-Windows-x64.zip" Luma.exe
cp Luma.exe "$dest/Luma.exe"
pkg="$temp/package"
mkdir -p "$pkg/DEBIAN" "$pkg/usr/bin" "$pkg/usr/share/applications" "$pkg/usr/share/icons/hicolor/512x512/apps"
install -m 755 Luma "$pkg/usr/bin/luma"
for png in icons/*.png; do
  n=$(basename "$png" .png)
  install -Dm644 "$png" "$pkg/usr/share/icons/hicolor/${n}x${n}/apps/luma.png"
done
install -Dm644 luma.png "$pkg/usr/share/pixmaps/luma.png"
cat > "$pkg/usr/share/applications/luma.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=Luma
GenericName=Music Player
Comment=Play your local music library offline
Exec=/usr/bin/luma
Icon=luma
StartupWMClass=Luma
Terminal=false
Categories=AudioVideo;Audio;Player;
DESKTOP
cat > "$pkg/DEBIAN/control" <<'DEB'
Package: luma-player
Version: 2.3.0
Architecture: amd64
Section: sound
Priority: optional
Maintainer: Benyamin Karimi <luma@localhost>
Depends: xdg-utils
Recommends: www-browser
Description: Offline music player with synced lyrics and custom themes
 Luma runs on your desktop using a local browser window.
DEB
find "$pkg" -type d -exec chmod 755 {} +
chmod 644 "$pkg/DEBIAN/control" "$pkg/usr/share/applications/luma.desktop"
dpkg-deb -Zgzip -z3 --root-owner-group --build "$pkg" "$dest/Luma-Linux-amd64.deb"
