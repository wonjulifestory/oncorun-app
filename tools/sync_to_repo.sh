#!/usr/bin/env bash
# Copy the two working folders into this monorepo (pwa/ + android/), excluding secrets and build outputs.
#   bash tools/sync_to_repo.sh            # copy only
#   bash tools/sync_to_repo.sh --check    # copy + secret scan (no commit)
# Then: git add -A && git commit -m "..." && git push
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
PWA_SRC="${PWA_SRC:-/workspace/oncorun-pace-pwa}"
AND_SRC="${AND_SRC:-/workspace/oncorun-android}"
# tar-based copy (no rsync on the box). --delete semantics: the target folder is recreated each time.
COMMON=(--exclude='node_modules' --exclude='.git' --exclude='__pycache__' --exclude='*.pyc' --exclude='.DS_Store' --exclude='*.log'
        --exclude='keys' --exclude='*.jks' --exclude='*.keystore' --exclude='keystore.properties' --exclude='local.properties'
        --exclude='*.apk' --exclude='*.aab' --exclude='*.idsig' --exclude='.env*' --exclude='.gradle' --exclude='.idea' --exclude='.cxx' --exclude='.kotlin')
copy() { local src="$1" dst="$2"; shift 2; rm -rf "$dst"; mkdir -p "$dst"; tar -C "$src" "${COMMON[@]}" "$@" -cf - . | tar -C "$dst" -xf -; }
copy "$PWA_SRC" "$REPO/pwa"
copy "$AND_SRC" "$REPO/android" \
  --exclude='./dist' --exclude='./www' --exclude='./test-evidence' \
  --exclude='./android/build' --exclude='./android/app/build' \
  --exclude='./android/capacitor-cordova-android-plugins' --exclude='./android/app/src/main/assets/public' \
  --exclude='./android/app/src/main/assets/capacitor.config.json' --exclude='./android/app/src/main/assets/capacitor.plugins.json' \
  --exclude='./android/app/src/main/res/xml/config.xml'
echo "[sync] pwa/ $(find "$REPO/pwa" -type f | wc -l) files, android/ $(find "$REPO/android" -type f | wc -l) files"
if [ "${1:-}" = "--check" ]; then
  cd "$REPO"; bad=0
  if find . -path ./.git -prune -o -type f \( -iname '*.jks' -o -iname '*.keystore' -o -iname 'keystore.properties' -o -iname 'local.properties' -o -iname '*.apk' -o -iname '*.aab' \) -print | grep -q .; then echo "!! forbidden file present"; bad=1; fi
  KP="$AND_SRC/keys/keystore.properties"
  if [ -f "$KP" ]; then  # make sure no keystore password text leaked into any copied file (values are never printed)
    tmp=$(mktemp); sed -n 's/^\(storePassword\|keyPassword\)=//p' "$KP" | awk 'length>=4' > "$tmp"
    if [ -s "$tmp" ] && grep -rIlF -f "$tmp" --exclude-dir=.git . | grep -q .; then echo "!! keystore password text found in repo files"; bad=1; fi
    rm -f "$tmp"
  fi
  [ $bad = 0 ] && echo "[check] no secrets found" || { echo "[check] FAILED"; exit 1; }
fi
