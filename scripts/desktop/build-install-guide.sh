#!/bin/bash
# Render docs/install/read-me-first.html to the PDF that ships inside the DMG.
# Uses the headless mode of a locally installed Chrome; nothing is downloaded.
# Usage: scripts/desktop/build-install-guide.sh [output.pdf]
set -euo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
source_html="$root/docs/install/read-me-first.html"
output="${1:-$root/docs/install/OneBrain-Read-Me-First.pdf}"

chrome=""
for candidate in \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "$(command -v google-chrome || true)" \
  "$(command -v chromium || true)"; do
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then
    chrome="$candidate"
    break
  fi
done
if [ -z "$chrome" ]; then
  echo "Chrome or Chromium is needed to render the install guide." >&2
  exit 1
fi

profile="$(mktemp -d)"
trap 'rm -rf "$profile"' EXIT
"$chrome" --headless --disable-gpu --no-pdf-header-footer \
  --user-data-dir="$profile" \
  --print-to-pdf="$output" "file://$source_html" >/dev/null 2>&1

if [ ! -s "$output" ]; then
  echo "Rendering the install guide failed: $output is empty." >&2
  exit 1
fi
echo "Install guide written to $output"
