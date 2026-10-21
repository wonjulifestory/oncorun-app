#!/usr/bin/env bash
# Sync latest PWA → build debug APK + signed release AAB/APK → copy to dist/
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-21-openjdk-amd64}" ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
export PATH="$HOME/opt/node22/bin:$PATH"
bash "$ROOT/tools/sync_web.sh"
[ -f "$ROOT/keys/keystore.properties" ] || { echo "missing keys/keystore.properties (upload key)"; exit 1; }
cd "$ROOT/android" && echo "sdk.dir=$ANDROID_HOME" > local.properties
./gradlew --no-daemon -q clean assembleDebug bundleRelease assembleRelease
V=$(grep ^appVersionName gradle.properties | cut -d= -f2); C=$(grep ^appVersionCode gradle.properties | cut -d= -f2)
mkdir -p "$ROOT/dist"
cp app/build/outputs/bundle/release/app-release.aab "$ROOT/dist/oncorun-pace-v${V}-${C}-release.aab"
cp app/build/outputs/apk/release/app-release.apk   "$ROOT/dist/oncorun-pace-v${V}-${C}-release.apk"
cp app/build/outputs/apk/debug/app-debug.apk       "$ROOT/dist/oncorun-pace-v${V}-${C}-debug.apk"
ls -la "$ROOT/dist"
