#!/bin/sh
# Build Jev Focus into build/Jev Focus.app and open it.  ./build.sh [--no-open]
set -e
cd "$(dirname "$0")"
APP="build/Jev Focus.app"
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O -swift-version 5 -framework Cocoa JevFocus.swift -o "$APP/Contents/MacOS/JevFocus"
cp questions.json "$APP/Contents/Resources/"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Jev Focus</string>
  <key>CFBundleIdentifier</key><string>com.rhyslindmark.jevfocus</string>
  <key>CFBundleExecutable</key><string>JevFocus</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1</string>
  <key>LSUIElement</key><true/>
  <key>NSScreenCaptureUsageDescription</key><string>Jev Focus reads the front window to judge whether it's work.</string>
  <key>NSAppleEventsUsageDescription</key><string>Jev Focus reads your browser's current tab URL to judge whether it's work.</string>
</dict></plist>
PLIST
# Sign with a stable identity if there is one, so macOS keeps the app's
# Accessibility and Screen Recording permissions across rebuilds. Make one with
# Keychain Access > Certificate Assistant > Create a Certificate (Code Signing),
# named "Jev Focus Dev". Without it, sign ad hoc and re-allow after each build.
if security find-identity -p codesigning | grep -q '"Jev Focus Dev"'; then
  codesign --force -s "Jev Focus Dev" "$APP"
else
  codesign --force -s - "$APP"
fi
echo "Built $APP"
[ "$1" = "--no-open" ] || open "$APP"
