#!/usr/bin/env bash
# Validate the packaged font runtime and real COLRv1 color pixels without opening
# a user's workspace. Accept an extracted AppDir for local reproduction as well.
set -euo pipefail
ulimit -c 0

INPUT="${1:?usage: test-appimage-fonts.sh <AppImage-or-AppDir> [COLRv1-font]}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORK="$(mktemp -d)"
# Release all temporary fonts, caches and the extracted test artifact.
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

if [[ -d "$INPUT" ]]; then
  ROOT="$(cd "$INPUT" && pwd)"
else
  cp -- "$INPUT" "$WORK/test.AppImage"
  chmod +x "$WORK/test.AppImage"
  (cd "$WORK" && ./test.AppImage --appimage-extract >/dev/null)
  ROOT="$WORK/squashfs-root"
fi
if [[ ! -s "$ROOT/usr/lib/libfreetype.so.6" ]]; then
  echo "error: packaged FreeType is missing" >&2
  exit 1
fi

mkdir -p "$WORK/fonts" "$WORK/cache"
if [[ -n "${2:-}" ]]; then
  cp -- "$2" "$WORK/fonts/Noto-COLRv1.ttf"
else
  curl --fail --location --retry 2 --max-time 60 \
    -o "$WORK/fonts/Noto-COLRv1.ttf" \
    https://raw.githubusercontent.com/googlefonts/noto-emoji/8998f5dd683424a73e2314a8c1f1e359c19e8742/fonts/Noto-COLRv1.ttf
  FONT_SHA256=0ae57fe58645638523ba35f388d93739d292539a9acb84df5700c81b1e1a28d2
  echo "$FONT_SHA256  $WORK/fonts/Noto-COLRv1.ttf" | sha256sum --check
fi
# A private Fontconfig config prevents system bitmap emoji from masking this regression.
cat > "$WORK/fonts.conf" <<EOF
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig><dir>$WORK/fonts</dir><cachedir>$WORK/cache</cachedir></fontconfig>
EOF

# Use AppImage's helper layout; no smoke-test files remain in an input AppDir.
PROBE="$ROOT/usr/bin/zync-font-smoke-$$"
trap 'rm -f "$PROBE"; cleanup' EXIT
cc "$SCRIPT_DIR/appimage-font-smoke.c" -o "$PROBE" \
  $(pkg-config --cflags --libs gtk+-3.0 webkit2gtk-4.1 freetype2) -ldl

cd "$ROOT/usr"
TEST_ENV=(env "LD_LIBRARY_PATH=$ROOT/usr/lib" "FONTCONFIG_FILE=$WORK/fonts.conf"
  "GSETTINGS_SCHEMA_DIR=$ROOT/usr/share/glib-2.0/schemas"
  "ZYNC_EXPECTED_FREETYPE=$ROOT/usr/lib/libfreetype.so.6" WEBKIT_DISABLE_COMPOSITING_MODE=1)
# Offscreen canvas font rendering does not need GPU compositing. This override
# belongs only to the test process, never to AppRun or the shipped application.
if [[ -n "${WAYLAND_DISPLAY:-}" || -n "${DISPLAY:-}" ]]; then
  timeout --kill-after=3s 25s "${TEST_ENV[@]}" "$PROBE"
else
  xvfb-run -a timeout --kill-after=3s 25s "${TEST_ENV[@]}" GDK_BACKEND=x11 "$PROBE"
fi
