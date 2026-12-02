#!/usr/bin/env bash
# Builds PocketForge's Android player (players/android) with Android's own command-line tools -- no Android Studio,
# no Gradle: aapt2 (the manifest and icons), javac + d8 (the one Java screen), zipalign. Run on GitHub Actions
# (.github/workflows/players.yml), whose Ubuntu machines have the Android SDK.
#
# Out: build/pf-player-android.apk -- NOT signed: PocketForge puts a game in it and signs it on the phone
# (src/export/apk.ts). A placeholder page is in assets/game/index.html until then.
set -euo pipefail
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -n "$SDK" ] || { echo "No Android SDK (ANDROID_HOME)"; exit 1; }
# (pinned: a newer preview platform on the build machine would write "DEV" into the app)
BT="$SDK/build-tools/${BUILD_TOOLS:-34.0.0}"
PLATFORM="$SDK/platforms/${PLATFORM_NAME:-android-34}"
[ -d "$BT" ] && [ -d "$PLATFORM" ] || { echo "Install build-tools;34.0.0 and platforms;android-34 (sdkmanager)"; exit 1; }
JAR="$PLATFORM/android.jar"
echo "build-tools: $BT"; echo "platform: $PLATFORM"

OUT=build
rm -rf "$OUT"; mkdir -p "$OUT/classes" "$OUT/assets/game"

# 1. the manifest and the icons: compiled and linked into a first APK (Android 7 and up; targets Android 14)
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest AndroidManifest.xml \
  --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 1.0 "$OUT/res.zip"

# 2. the Java screen: compiled, then turned into Android's own bytecode (classes.dex)
javac -source 8 -target 8 -bootclasspath "$JAR" -classpath "$JAR" -Xlint:-options -d "$OUT/classes" \
  src/com/pocketforge/player/MainActivity.java
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')

# 3. together, with the placeholder page, then aligned (stored files on 4-byte boundaries, as Android wants)
cp placeholder.html "$OUT/assets/game/index.html"
cp "$OUT/base.apk" "$OUT/unaligned.apk"
(cd "$OUT" && zip -q -X unaligned.apk classes.dex assets/game/index.html)
"$BT/zipalign" -p -f 4 "$OUT/unaligned.apk" "$OUT/pf-player-android.apk"
ls -l "$OUT/pf-player-android.apk"
"$BT/aapt2" dump badging "$OUT/pf-player-android.apk" | head -5
