#!/usr/bin/env bash
# Rebuild OTE's editor from a pinned checkout and package it for offline use.
set -euo pipefail
ote_root="$(cd "$(dirname "$0")/../.." && pwd)"
revision=31e26977dfc5d2bc3e35380386a37ff9727662bf
fonts_revision=b076417b5880bd4154bd22f00695b1d28c6bea83
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

checkout() {
  git init -q "$2"
  git -C "$2" fetch -q --depth=1 "$1" "$3"
  git -C "$2" checkout -q --detach "$3"
}

checkout https://github.com/storytold/designcraft "$scratch/source" "$revision"
checkout https://github.com/storytold/craft-fonts "$scratch/fonts" "$fonts_revision"
export CRAFT_FONTS_DIR="$scratch/fonts" CRAFT_FONTS_REQUIRED=1
export DESIGNCRAFT_BUILD_SHA="$revision"
cd "$scratch/source"
patch="$ote_root/packages/designcraft-web/add-font.patch"
git apply "$patch"
# Use the upstream version, packaging layout, licences and hosting notes.
source packaging/env.sh
cargo build --release --locked -p designcraft-web --target wasm32-unknown-unknown
mkdir -p dist/web
wasm-bindgen --target web --weak-refs --out-dir dist/web --out-name designcraft-web \
  "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/designcraft-web.wasm"
cp apps/designcraft-web/index.html dist/web/
cp assets/fonts/OFL-*.txt dist/web/
bash packaging/web/package.sh --skip-build
python3 "$ote_root/tools/designcraft/vendor-web-editor.py" \
  --source-archive "$DIST/designcraft-web-$VERSION.zip" --revision "$revision" \
  --fonts-revision "$fonts_revision" --patch "$patch"
python3 "$ote_root/tools/designcraft/package-web-editor.py"
