#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
DIST_DIR="$ROOT_DIR/dist"
VERSION_CODE="$(python3 -c 'import re, sys; t = open(sys.argv[1]).read(); print(re.search(r"android:versionCode=\"(\d+)\"", t).group(1))' "$ANDROID_DIR/AndroidManifest.xml")"
VERSION_NAME="$(python3 -c 'import re, sys; t = open(sys.argv[1]).read(); print(re.search(r"android:versionName=\"([^\"]+)\"", t).group(1))' "$ANDROID_DIR/AndroidManifest.xml")"
OUT_APK="$DIST_DIR/AliceStudyRoom-v${VERSION_NAME}-vc${VERSION_CODE}.apk"

SDK_ROOT="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-/tmp/android-sdk}}"
ANDROID_JAR="$(ls -1 "$SDK_ROOT"/platforms/android-*/android.jar 2>/dev/null | sort -V | tail -n 1 || true)"
BT_DIR="$(ls -1d "$SDK_ROOT"/build-tools/* 2>/dev/null | sort -V | tail -n 1 || true)"

if [[ -z "$ANDROID_JAR" || ! -f "$ANDROID_JAR" ]]; then
  echo "Error: Could not find android.jar under $SDK_ROOT/platforms/" >&2
  exit 1
fi
if [[ -z "$BT_DIR" || ! -x "$BT_DIR/aapt2" ]]; then
  echo "Error: Could not find Android build-tools (aapt2, d8, zipalign, apksigner) under $SDK_ROOT/build-tools/" >&2
  exit 1
fi

AAPT2="$BT_DIR/aapt2"
D8="$BT_DIR/d8"
ZIPALIGN="$BT_DIR/zipalign"
APKSIGNER="$BT_DIR/apksigner"

echo "==> Building AliceStudyRoom v${VERSION_NAME} (versionCode ${VERSION_CODE})"
echo "==> Using Android platform: $ANDROID_JAR"
echo "==> Using build-tools:      $BT_DIR"

# 1. Clean & prepare build workspace
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/assets/www" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$DIST_DIR"

# 2. Stage local web app assets & ES modules (zero CDN dependencies)
cp -R "$ROOT_DIR/public/assets" "$BUILD_DIR/assets/www/assets"
cp -R "$ROOT_DIR/public/vendor" "$BUILD_DIR/assets/www/vendor"
if [[ -d "$ROOT_DIR/public/styles" ]]; then
  cp -R "$ROOT_DIR/public/styles" "$BUILD_DIR/assets/www/styles"
fi
mkdir -p "$BUILD_DIR/assets/www/src"
(cd "$ROOT_DIR/src" && find . -type f \( -name '*.js' -o -name '*.mjs' \) -print0 | while IFS= read -r -d '' f; do
  mkdir -p "$BUILD_DIR/assets/www/src/$(dirname "$f")"
  cp "$f" "$BUILD_DIR/assets/www/src/$f"
done)

# Strip self-hosted proxy attribute for APK so AndroidBridge supplies the Gemini API key directly
python3 - "$ROOT_DIR/public/index.html" "$BUILD_DIR/assets/www/index.html" <<'PY'
import sys
src, dst = sys.argv[1], sys.argv[2]
with open(src, "r", encoding="utf-8") as f:
    html = f.read()
html = html.replace('<html lang="en" data-api-proxy="/api/gemini">', '<html lang="en">')
with open(dst, "w", encoding="utf-8") as f:
    f.write(html)
PY

# 3. Compile Android resources
echo "==> Compiling resources with aapt2..."
"$AAPT2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/res.zip"

# 4. Link resources, manifest, and bundled web assets
echo "==> Linking APK skeleton with aapt2..."
"$AAPT2" link \
  -I "$ANDROID_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$BUILD_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  -o "$BUILD_DIR/unaligned.apk" \
  "$BUILD_DIR/res.zip"

# 5. Resolve Java sources (allow optional GEMINI_API_KEY env override or clean-checkout empty default)
API_CONFIG_JAVA="$ANDROID_DIR/java/com/alicestudyroom/app/ApiConfig.java"
if [[ -n "${GEMINI_API_KEY:-}" || ! -f "$API_CONFIG_JAVA" ]]; then
  if [[ -n "${GEMINI_API_KEY:-}" ]]; then
    echo "==> Overriding ApiConfig.GEMINI_API_KEY from GEMINI_API_KEY environment variable"
  else
    echo "==> Generating default empty ApiConfig.java (configure API key in Settings -> AI & API)"
  fi
  mkdir -p "$BUILD_DIR/src_override/com/alicestudyroom/app"
  API_CONFIG_JAVA="$BUILD_DIR/src_override/com/alicestudyroom/app/ApiConfig.java"
  python3 - "$API_CONFIG_JAVA" <<'PY'
import os, sys
key = os.environ.get("GEMINI_API_KEY", "").replace("\\", "\\\\").replace('"', '\\"')
with open(sys.argv[1], "w", encoding="utf-8") as f:
    f.write(f'''package com.alicestudyroom.app;

final class ApiConfig {{
    private ApiConfig() {{}}
    static final String GEMINI_API_KEY = "{key}";
}}
''')
PY
fi

JAVA_FILES=(
  "$ANDROID_DIR/java/com/alicestudyroom/app/MainActivity.java"
  "$API_CONFIG_JAVA"
)
while IFS= read -r rfile; do
  JAVA_FILES+=("$rfile")
done < <(find "$BUILD_DIR/gen" -name '*.java')

echo "==> Compiling Java sources (${#JAVA_FILES[@]} files)..."
javac --release 11 -cp "$ANDROID_JAR" -d "$BUILD_DIR/classes" "${JAVA_FILES[@]}"

# 6. Dex compiled bytecode
echo "==> Dexing bytecode with d8..."
CLASS_FILES=()
while IFS= read -r cfile; do
  CLASS_FILES+=("$cfile")
done < <(find "$BUILD_DIR/classes" -name '*.class')

"$D8" --min-api 24 --lib "$ANDROID_JAR" --output "$BUILD_DIR/dex" "${CLASS_FILES[@]}"

# 7. Inject classes.dex into APK archive
echo "==> Packaging classes.dex into APK..."
python3 - "$BUILD_DIR/unaligned.apk" "$BUILD_DIR/dex/classes.dex" <<'PY'
import sys, zipfile
apk_path, dex_path = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk_path, "a", compression=zipfile.ZIP_DEFLATED) as zf:
    zf.write(dex_path, arcname="classes.dex")
PY

# 8. Align APK on 4-byte boundaries
echo "==> Aligning APK with zipalign..."
"$ZIPALIGN" -f -p 4 "$BUILD_DIR/unaligned.apk" "$BUILD_DIR/aligned.apk"

# 9. Resolve persistent user-space signing keystore (never committed to repo)
#    Precedence: $ANDROID_KEYSTORE_PATH -> ~/.android/alice-study-room-debug.keystore
#    (auto-migrates legacy android/debug.keystore on first run if present)
PERSISTENT_KEYSTORE_DIR="$HOME/.android"
DEFAULT_KEYSTORE="$PERSISTENT_KEYSTORE_DIR/alice-study-room-debug.keystore"
LEGACY_KEYSTORE="$ANDROID_DIR/debug.keystore"
KEYSTORE="${ANDROID_KEYSTORE_PATH:-$DEFAULT_KEYSTORE}"
KEY_ALIAS="${ANDROID_KEY_ALIAS:-alicestudyroom}"
KEYSTORE_PASS="${ANDROID_KEYSTORE_PASS:-android}"
KEY_PASS="${ANDROID_KEY_PASS:-$KEYSTORE_PASS}"

mkdir -p "$(dirname "$KEYSTORE")"
if [[ ! -f "$KEYSTORE" && -z "${ANDROID_KEYSTORE_PATH:-}" && -f "$LEGACY_KEYSTORE" ]]; then
  echo "==> Migrating legacy keystore $LEGACY_KEYSTORE -> $KEYSTORE..."
  cp "$LEGACY_KEYSTORE" "$KEYSTORE"
  chmod 600 "$KEYSTORE"
fi

if [[ ! -f "$KEYSTORE" ]]; then
  echo "==> Generating persistent signing keystore at $KEYSTORE..."
  keytool -genkeypair \
    -v \
    -keystore "$KEYSTORE" \
    -storepass "$KEYSTORE_PASS" \
    -keypass "$KEY_PASS" \
    -alias "$KEY_ALIAS" \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Alice Study Room, OU=Mobile, O=AliceStudyRoom, L=Study, S=Cozy, C=US"
  chmod 600 "$KEYSTORE"
else
  echo "==> Reusing persistent signing keystore: $KEYSTORE"
fi

# 10. Sign APK (v1 + v2 + v3 schemes)
echo "==> Signing APK with apksigner..."
"$APKSIGNER" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$KEYSTORE_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

# 11. Verify signature & print signer certificate SHA-256
echo "==> Verifying APK signature..."
"$APKSIGNER" verify --verbose --print-certs "$OUT_APK"

ls -lh "$OUT_APK"
echo "==> Successfully built signed APK: $OUT_APK"
