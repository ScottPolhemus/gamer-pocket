#!/usr/bin/env bash
# Builds the binjgb emulator core to src/emulator/binjgb/binjgb.wasm using
# plain clang + wasm-ld (no Emscripten or WASI SDK required).
#
#   git submodule update --init native/binjgb
#   npm run build:wasm
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NATIVE="$ROOT/native"
BINJGB="$NATIVE/binjgb/src"
OUT="$ROOT/src/emulator/binjgb/binjgb.wasm"
CLANG="${CLANG:-clang}"

if [[ ! -f "$BINJGB/emulator.c" ]]; then
  echo "binjgb sources missing: run 'git submodule update --init native/binjgb'" >&2
  exit 1
fi

"$CLANG" \
  --target=wasm32 -std=gnu11 -O3 -flto -DNDEBUG \
  -nostdlib -nostdlibinc -ffreestanding \
  -mbulk-memory -mnontrapping-fptoint -msign-ext -mmutable-globals \
  -isystem "$NATIVE/libc/include" -I "$BINJGB" \
  -Wall -Wno-unused-function -Wno-unused-variable -Wno-unused-but-set-variable \
  -Wl,--no-entry -Wl,--strip-all -Wl,--gc-sections \
  -Wl,--initial-memory=4194304 -Wl,-z,stack-size=262144 \
  -o "$OUT" \
  "$NATIVE/libc/libc.c" \
  "$NATIVE/gamer_pocket.c" \
  "$BINJGB/emulator.c" \
  "$BINJGB/common.c"

echo "Built $OUT ($(wc -c < "$OUT") bytes)"
