#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   PARENT_PORTAL_URL="https://stately-alcove-tdrm3.web.app/parent" \
#   DQA_KEYSTORE_PATH="$HOME/dqa-keys/dqa-parent-upload.jks" \
#   DQA_KEYSTORE_PASS="your-keystore-password" \
#   ./scripts/build-release.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT_PORTAL_URL="${PARENT_PORTAL_URL:-https://stately-alcove-tdrm3.web.app/parent}"
DQA_KEY_ALIAS="${DQA_KEY_ALIAS:-dqa-parent}"

if [ -z "${DQA_KEYSTORE_PATH:-}" ] || [ ! -f "$DQA_KEYSTORE_PATH" ]; then
  echo "Error: Set DQA_KEYSTORE_PATH to your backed-up .jks keystore file."
  exit 1
fi
if [ -z "${DQA_KEYSTORE_PASS:-}" ]; then
  echo "Error: Set DQA_KEYSTORE_PASS to your keystore password."
  exit 1
fi

gradle_cmd="${GRADLE_BIN:-gradle}"

"$gradle_cmd" -p "$ROOT_DIR" --no-daemon --max-workers=2 bundleRelease \
  -PPARENT_PORTAL_URL="$PARENT_PORTAL_URL" \
  -PDQA_KEYSTORE_PATH="$DQA_KEYSTORE_PATH" \
  -PDQA_KEYSTORE_PASS="$DQA_KEYSTORE_PASS" \
  -PDQA_KEY_ALIAS="$DQA_KEY_ALIAS"

"$gradle_cmd" -p "$ROOT_DIR" --no-daemon --max-workers=2 assembleRelease \
  -PPARENT_PORTAL_URL="$PARENT_PORTAL_URL" \
  -PDQA_KEYSTORE_PATH="$DQA_KEYSTORE_PATH" \
  -PDQA_KEYSTORE_PASS="$DQA_KEYSTORE_PASS" \
  -PDQA_KEY_ALIAS="$DQA_KEY_ALIAS"

mkdir -p "$ROOT_DIR/../public/downloads"
cp "$ROOT_DIR/app/build/outputs/bundle/release/app-release.aab" "$ROOT_DIR/../public/downloads/darul-quran-parent-release.aab"
cp "$ROOT_DIR/app/build/outputs/apk/release/app-release.apk" "$ROOT_DIR/../public/downloads/darul-quran-parent-release.apk"

echo "Signed AAB: $ROOT_DIR/../public/downloads/darul-quran-parent-release.aab"
echo "Signed APK: $ROOT_DIR/../public/downloads/darul-quran-parent-release.apk"
