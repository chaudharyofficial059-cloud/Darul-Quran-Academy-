#!/usr/bin/env bash
set -euo pipefail

# Run this on your local machine (or secure CI vault) to create a permanent
# Google Play Upload Keystore that you control and back up safely.
KEYSTORE_PATH="${1:-$HOME/dqa-keys/dqa-parent-upload.jks}"
KEY_ALIAS="${2:-dqa-parent}"

mkdir -p "$(dirname "$KEYSTORE_PATH")"
if [ -f "$KEYSTORE_PATH" ]; then
  echo "Keystore already exists at: $KEYSTORE_PATH"
  exit 1
fi

keytool -genkeypair -v \
  -keystore "$KEYSTORE_PATH" \
  -alias "$KEY_ALIAS" \
  -keyalg RSA \
  -keysize 2048 \
  -validity 10000 \
  -dname "CN=Darul Quran Academy, OU=Parent Portal, O=Darul Quran Academy, L=Mumbai, ST=Maharashtra, C=IN"

chmod 600 "$KEYSTORE_PATH"

echo ""
echo "=== IMPORTANT: BACK UP THIS FILE IMMEDIATELY ==="
echo "1. Copy $KEYSTORE_PATH to at least 2 secure places (encrypted cloud backup + offline USB)."
echo "2. Save the keystore password and alias ($KEY_ALIAS) in a password manager."
echo "3. Print its SHA-256 fingerprint for /.well-known/assetlinks.json:"
keytool -list -v -keystore "$KEYSTORE_PATH" -alias "$KEY_ALIAS" | grep -E "Alias name:|SHA256:"
