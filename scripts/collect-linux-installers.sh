#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST_DIR="$REPO_ROOT/instaladores/linux"
mkdir -p "$DEST_DIR"

copied=0

copy_matches() {
  local dir="$1"
  local ext="$2"
  if [[ ! -d "$dir" ]]; then
    return
  fi
  shopt -s nullglob
  local matches=("$dir"/*."$ext")
  shopt -u nullglob
  for file in "${matches[@]}"; do
    cp -f -- "$file" "$DEST_DIR/"
    echo "Copiado: $(basename "$file") -> instaladores/linux/"
    copied=$((copied + 1))
  done
}

copy_matches "$REPO_ROOT/src-tauri/target/release/bundle/deb" "deb"
copy_matches "$REPO_ROOT/src-tauri/target/release/bundle/rpm" "rpm"
copy_matches "$REPO_ROOT/src-tauri/target/release/bundle/appimage" "AppImage"
copy_matches "$REPO_ROOT/packaging/arch" "pkg.tar.zst"

if [[ "$copied" -eq 0 ]]; then
  echo "Nenhum instalador Linux encontrado. Rode o build primeiro (ex.: cargo tauri build --bundles deb,rpm)." >&2
  exit 1
fi

echo "Total de instaladores Linux copiados: $copied"
