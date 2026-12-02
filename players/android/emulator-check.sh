#!/usr/bin/env bash
# GitHub's run of a game made by PocketForge's export on an Android emulator (.github/workflows/players.yml):
# installed, opened, given 40 seconds, then its screen pictured and what its page said to the console kept.
# Fails if it won't install, won't stay open, or its page threw an error.
set -uo pipefail
APK="$1"; OUT="$2"
PKG=com.pocketforge.check.racer
mkdir -p "$OUT"
adb wait-for-device
adb shell getprop ro.build.version.release
adb shell dumpsys package com.google.android.webview | grep -m1 versionName || true
adb install -r "$APK" || { echo "::error::the game's .apk didn't install"; exit 1; }
adb logcat -c
adb shell am start -W -n "$PKG/com.pocketforge.player.MainActivity"
sleep 40
adb exec-out screencap -p > "$OUT/android-racer.png"
# a tap on the screen's middle, then a few seconds more (a game waiting for a first touch starts)
adb shell input tap 960 540 || true
sleep 6
adb exec-out screencap -p > "$OUT/android-racer-2.png"
adb logcat -d > "$OUT/logcat.txt"
grep -E "CONSOLE|chromium" "$OUT/logcat.txt" | tail -60 > "$OUT/console.txt" || true
cat "$OUT/console.txt"
if ! adb shell pidof "$PKG" > /dev/null; then echo "::error::the game closed by itself"; exit 1; fi
if grep -E "Uncaught|SyntaxError|TypeError|ReferenceError" "$OUT/console.txt"; then echo "::error::the game's page threw an error"; exit 1; fi
echo "the game ran"
