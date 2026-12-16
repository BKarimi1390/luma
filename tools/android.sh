#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
dest="$PWD/website/downloads"
mkdir -p "$dest"
temp=$(mktemp -d)
bt="${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}"
jar="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
mkdir -p "$temp/classes"
"$bt/aapt" package -f -M native/android/AndroidManifest.xml -I "$jar" -S native/android/res -A dist -0 mp3 -F "$temp/raw.apk"
if [ -n "${ECJ:-}" ]; then compiler=(java -jar "$ECJ" -1.8 -bootclasspath "$jar:$bt/core-lambda-stubs.jar"); else compiler=(javac -source 8 -target 8 -bootclasspath "$jar"); fi
"${compiler[@]}" -cp "$jar" -d "$temp/classes" native/android/Luma.java
cd "$temp"
"$bt/d8" --min-api 26 --lib "$jar" --output . classes/ir/metora/luma/*.class
zip -q raw.apk classes.dex
"$bt/zipalign" -f 4 raw.apk aligned.apk
if [ -z "${LUMA_KEYSTORE:-}" ]; then
 export LUMA_KEYSTORE="$temp/preview.p12"
 export LUMA_KEY_PASS=$(openssl rand -hex 20)
 keytool -genkeypair -keystore "$LUMA_KEYSTORE" -alias preview -keyalg RSA -keysize 3072 -validity 3650 -storepass:env LUMA_KEY_PASS -dname "CN=Luma Preview"
fi
apk="$dest/Luma-Android.apk"
"$bt/apksigner" sign --ks "$LUMA_KEYSTORE" --ks-pass env:LUMA_KEY_PASS --v4-signing-enabled false --out "$apk" aligned.apk
"$bt/apksigner" verify --verbose --print-certs "$apk"
"$bt/aapt" dump badging "$apk" | head -15
