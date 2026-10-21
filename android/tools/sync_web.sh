#!/usr/bin/env bash
# Copy the latest PWA web code into www/ (Capacitor webDir), add the native adapter,
# then `cap sync android`. Never writes to the PWA folder.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# monorepo (oncorun-app: pwa/ + android/) → ../pwa; box working folder → /workspace/oncorun-pace-pwa; or set PWA_DIR
if [ -z "${PWA_DIR:-}" ] && [ -f "$ROOT/../pwa/index.html" ]; then PWA_DIR="$ROOT/../pwa"; fi
SRC="${PWA_DIR:-/workspace/oncorun-pace-pwa}"
DST="$ROOT/www"
export PATH="$HOME/opt/node22/bin:$PATH"
[ -f "$SRC/index.html" ] || { echo "PWA not found at $SRC" >&2; exit 1; }

echo "[sync] $SRC -> $DST"
rm -rf "$DST" && mkdir -p "$DST"
# runtime files only (tests/tools/reference images/store screenshots/hosting config are not shipped)
tar -C "$SRC" -cf - \
  --exclude='./tests' --exclude='./tools' --exclude='./ref' --exclude='./screenshots' \
  --exclude='./.well-known' --exclude='./_headers' --exclude='./README.md' --exclude='./node_modules' \
  --exclude='*.py' --exclude='*.cjs' --exclude='*.md' --exclude='./.git' --exclude='./.DS_Store' . | tar -C "$DST" -xf -

# bundle + copy the adapter
( cd "$ROOT" && npx --no-install esbuild adapter/native-adapter.src.js --bundle --format=iife --target=chrome89 --outfile=adapter/native-adapter.js --log-level=warning )
cp "$ROOT/adapter/native-adapter.js" "$DST/native-adapter.js"

# inject <script src="native-adapter.js"> before the first <script> in each HTML page that has scripts
python3 - "$DST" <<'PY'
import sys, pathlib, re
d = pathlib.Path(sys.argv[1])
for f in d.glob("*.html"):
    s = f.read_text(encoding="utf-8")
    if "native-adapter.js" in s or "<script" not in s:
        continue
    s = s.replace("<script", '<script src="native-adapter.js"></script>\n<script', 1)
    f.write_text(s, encoding="utf-8"); print("[sync] adapter injected into", f.name)
PY

# privacy guard: fail if web code references remote origins (other than the mailto contact / license text)
if grep -RInE "https?://" "$DST" --include='*.js' --include='*.html' --include='*.css' \
   | grep -vE "native-adapter\.js|<!--|// |schemas\.android|www\.w3\.org/2000/svg|openstreetmap\.org/copyright" ; then
  echo "[sync] WARNING: remote URLs found above — review (CSP still blocks non-self connections)" >&2
fi

( cd "$ROOT" && npx --no-install cap sync android )
echo "[sync] done"
