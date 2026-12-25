#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST_DIR="$REPO_ROOT/instaladores/windows"
mkdir -p "$DEST_DIR"

export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$PATH"

if ! command -v cargo-xwin >/dev/null 2>&1; then
  echo "cargo-xwin não encontrado em $HOME/.cargo/bin. Instale com: cargo install cargo-xwin --locked" >&2
  exit 1
fi

if ! command -v makensis >/dev/null 2>&1; then
  echo "makensis (NSIS) não encontrado no PATH." >&2
  exit 1
fi

echo "Cross-compilando instalador Windows NSIS (.exe) a partir do Linux..."
(
  cd "$REPO_ROOT"
  cargo-tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis
)

shopt -s nullglob
matches=("$REPO_ROOT/src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/"*.exe)
shopt -u nullglob

if [[ "${#matches[@]}" -eq 0 ]]; then
  echo "Nenhum instalador .exe encontrado após o build." >&2
  exit 1
fi

for file in "${matches[@]}"; do
  cp -f -- "$file" "$DEST_DIR/"
  echo "Copiado: $(basename "$file") -> instaladores/windows/"
done
