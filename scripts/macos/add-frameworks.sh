#!/usr/bin/env bash
set -euo pipefail

# apple-sdk-gen lacks these three frameworks. Declare the system imports
# used by tao's macos/ffi.rs and dock.rs, and osakit's export/script.rs.
framework() {
    local name=$1 symbols=$2
    local directory="$SDKROOT/System/Library/Frameworks/$name.framework"
    mkdir -p "$directory"
    cat > "$directory/$name.tbd" <<STUB
--- !tapi-tbd
tbd-version: 4
targets: [ x86_64-macos, arm64-macos ]
install-name: '/System/Library/Frameworks/$name.framework/Versions/A/$name'
exports:
  - targets: [ x86_64-macos, arm64-macos ]
    symbols: [ $symbols ]
...
STUB
}

framework ApplicationServices '_CGDisplayCreateUUIDFromDisplayID, _TransformProcessType'
framework Carbon '_LMGetKbdType, _TISGetInputSourceProperty, _kTISPropertyUnicodeKeyLayoutData, _TISCopyCurrentKeyboardLayoutInputSource'
framework OSAKit '_OSAScriptErrorRangeKey, _OSAScriptErrorMessageKey'
