#!/bin/sh
# Renames a built app to the dev identity: bundle ID com.example.audionook.dev, shown as
# "Audio Nook Dev". nitro-ui-macos writes macos/config.json's one bundleId into every build, so the
# Debug build is renamed after it is built, then signed again (ad hoc; scripts/run-dev.sh signs it
# with an Apple Development identity after this when one is in the keychain).
set -eu
app="$1"
plist="$app/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.example.audionook.dev" "$plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleName Audio Nook Dev" "$plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName Audio Nook Dev" "$plist" 2>/dev/null \
  || /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string Audio Nook Dev" "$plist"
codesign --force --deep --sign - --entitlements "$(dirname "$0")/../macos/Entitlements.plist" "$app" 2>&1 | grep -v 'replacing existing signature' || true
echo "Gave $app the dev identity (com.example.audionook.dev, Audio Nook Dev)"
