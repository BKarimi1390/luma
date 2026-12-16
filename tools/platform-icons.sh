#!/usr/bin/env bash
# Package the existing Luma artwork for platform launchers.
set -eu
cd "$(dirname "$0")/.."
art=public/icons/app.png
cp "$art" native/capacitor/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png
for n in 120 152 167 180; do
  convert "$art" -resize "${n}x${n}" -strip "PNG24:public/apple-touch-icon-${n}x${n}.png"
done
cp public/apple-touch-icon-180x180.png public/apple-touch-icon.png
cp public/apple-touch-icon.png public/apple-touch-icon-precomposed.png
cp public/apple-touch-icon.png public/icons/apple-touch-icon.png
for n in 16 22 24 32 40 48 64 96 128 192 256 512; do
  convert "$art" -resize "${n}x${n}" -strip "PNG24:native/desktop/icons/$n.png"
done
convert "$art" -alpha set -define icon:auto-resize=256,128,96,64,48,40,32,24,16 -strip public/favicon.ico
for p in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  n="${p#*:}"
  out="native/android/res/mipmap-${p%:*}"
  mkdir -p "$out"
  convert "$art" -resize "${n}x${n}" -strip "PNG24:$out/ic_launcher.png"
done
