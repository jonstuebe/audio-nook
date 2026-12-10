#!/bin/sh
# Builds the Debug app, signs it with a stable identity, and launches it against the dev server.
#
# `nitro-ui-macos run` signs ad hoc, so every rebuild has a new signature and macOS asks for the
# login keychain password before the app can read its saved sign-in. Signing with an Apple
# Development certificate keeps the signature's designated requirement the same across rebuilds,
# so the Keychain trusts each new build. Set NOOK_SIGN_IDENTITY to choose a certificate; with none
# in the keychain the build stays ad hoc, as `nitro-ui-macos run` leaves it.
#
# Usage: scripts/run-dev.sh [dev server URL, default http://localhost:8081]
set -eu
cd "$(dirname "$0")/.."
server="${1:-http://localhost:8081}"
app="macos/build/debug/Audio Nook.app"

[ "${NOOK_SKIP_BUILD:-}" = 1 ] || sh scripts/build.sh

identity="${NOOK_SIGN_IDENTITY:-$(security find-identity -v -p codesigning | sed -n 's/.*"\(Apple Development: [^"]*\)".*/\1/p' | head -n 1)}"
if [ -n "$identity" ]; then
  codesign --force --deep --sign "$identity" --entitlements macos/Entitlements.plist "$app" 2>&1 | grep -v 'replacing existing signature' || true
  echo "Signed with $identity"
else
  echo "No Apple Development certificate found; the build stays signed ad hoc."
fi

# Only this dev build is replaced: an installed release copy (also AudioNook) is left running.
pkill -f "build/debug/Audio Nook.app/Contents/MacOS/AudioNook" 2>/dev/null || true
if [ "${NOOK_BACKGROUND:-}" = 1 ]; then
  # Opened behind the front app, without taking the focus (for checks driven by accessibility).
  open -g -n "$app" --args -NitroUIDevServerURL "$server"
  echo "Opened in the background"
else
  # Launched directly, not through `open`, so the app's output (JS console included) lands in a log.
  log="macos/build/debug/AudioNook.log"
  nohup "$app/Contents/MacOS/AudioNook" -NitroUIDevServerURL "$server" > "$log" 2>&1 &
  echo "Launched; output in nitro/$log"
fi
