#!/usr/bin/env bash
# Run on the same Ubuntu baseline as the WebKit build. Its experimental COLRv1
# API must use the matching FreeType runtime, not a newer host's struct layouts.
set -euo pipefail

ROOT="${1:?usage: bundle-appimage-freetype.sh <AppDir> [FreeType-library] [copyright]}"
FREETYPE_LIBRARY="${2:-$(pkg-config --variable=libdir freetype2)/libfreetype.so.6}"
FREETYPE_COPYRIGHT="${3:-/usr/share/doc/libfreetype6/copyright}"
WEBKIT_LIBRARY="$ROOT/usr/lib/libwebkit2gtk-4.1.so.0"

for file in "$WEBKIT_LIBRARY" "$FREETYPE_LIBRARY" "$FREETYPE_COPYRIGHT"; do
  if [[ ! -s "$file" ]]; then
    echo "error: missing AppImage font dependency or license: $file" >&2
    exit 1
  fi
done

SONAME="$(LC_ALL=C readelf -d "$FREETYPE_LIBRARY" | awk '$2 == "(SONAME)" { print $5 }')"
if [[ "$SONAME" != '[libfreetype.so.6]' ]]; then
  echo "error: expected a libfreetype.so.6 shared library" >&2
  exit 1
fi
FREETYPE_MACHINE="$(LC_ALL=C readelf -h "$FREETYPE_LIBRARY" | sed -n 's/^  Machine: *//p')"
WEBKIT_MACHINE="$(LC_ALL=C readelf -h "$WEBKIT_LIBRARY" | sed -n 's/^  Machine: *//p')"
if [[ -z "$FREETYPE_MACHINE" || "$FREETYPE_MACHINE" != "$WEBKIT_MACHINE" ]]; then
  echo "error: FreeType and bundled WebKit architectures differ" >&2
  exit 1
fi

# Dereference the build system's SONAME symlink; no link may escape the AppDir.
install -m 644 -- "$FREETYPE_LIBRARY" "$ROOT/usr/lib/libfreetype.so.6"
install -D -m 644 -- "$FREETYPE_COPYRIGHT" "$ROOT/usr/share/doc/zync/freetype-copyright"
echo "==> Bundled matching FreeType runtime and license (color emoji retained)"
