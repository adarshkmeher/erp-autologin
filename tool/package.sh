#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for file in service-worker.js preferences.js otp.js vault.js keystore.js learn.js content.js popup.js; do
  node --check "$file"
done
node --test --test-isolation=none test/*.test.mjs
python3 -I tool/package.py "$@"
