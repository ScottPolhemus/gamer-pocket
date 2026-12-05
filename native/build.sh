#!/usr/bin/env bash
# Builds the emulator cores to src/emulator/cores/{sameboy,binjgb,mgba}.wasm using
# plain clang + wasm-ld (no Emscripten or WASI SDK required).
#
#   git submodule update --init native/sameboy native/binjgb native/mgba
#   npm run build:wasm            # all cores
#   npm run build:wasm -- mgba    # one core
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NATIVE="$ROOT/native"
OUT_DIR="$ROOT/src/emulator/cores"
CLANG="${CLANG:-clang}"

# Each core adds its optimization level: -O3 is 9-19% faster for binjgb, while
# mGBA and SameBoy are within 4% at -Os and about 20-35% smaller (see
# bench/README.md).
COMMON_FLAGS=(
  --target=wasm32 -std=gnu11 -flto -DNDEBUG
  -nostdlib -nostdlibinc -ffreestanding
  -mbulk-memory -mnontrapping-fptoint -msign-ext -mmutable-globals
  -isystem "$NATIVE/libc/include"
  -Wl,--no-entry -Wl,--strip-all -Wl,--gc-sections
  -Wl,--initial-memory=4194304 -Wl,-z,stack-size=262144
)

require() {
  if [[ ! -f "$1" ]]; then
    echo "$2 sources missing: run 'git submodule update --init native/$2'" >&2
    exit 1
  fi
}

report() {
  echo "Built $1 ($(wc -c < "$1") bytes)"
}

build_binjgb() {
  local src="$NATIVE/binjgb/src"
  local out="$OUT_DIR/binjgb.wasm"
  require "$src/emulator.c" binjgb
  "$CLANG" "${COMMON_FLAGS[@]}" -O3 -I "$src" \
    -Wall -Wno-unused-function -Wno-unused-variable -Wno-unused-but-set-variable \
    -o "$out" \
    "$NATIVE/libc/libc.c" \
    "$NATIVE/gamer_pocket.c" \
    "$src/emulator.c" \
    "$src/common.c"
  report "$out"
}

# mGBA's Game Boy core only: no GBA, debugger, frontend config, threads,
# file system, cheats, patches or tile caches (see native/mgba_wrapper.c).
MGBA_SOURCES=(
  core/core core/interface core/log core/serialize core/sync core/timing
  gb/audio gb/core gb/gb gb/input gb/io gb/mbc gb/memory gb/overrides
  gb/serialize gb/sio gb/timer gb/video gb/renderers/software
  gb/mbc/huc-3 gb/mbc/licensed gb/mbc/mbc gb/mbc/pocket-cam gb/mbc/tama5
  gb/mbc/unlicensed
  sm83/sm83 sm83/isa-sm83
  util/audio-buffer util/audio-resampler util/circle-buffer util/crc32
  util/hash util/interpolator util/md5 util/memory util/patch util/sha1
  util/string util/table util/vector util/vfs util/vfs/vfs-mem
)

build_mgba() {
  local src="$NATIVE/mgba/src"
  local out="$OUT_DIR/mgba.wasm"
  require "$src/gb/core.c" mgba
  local files=()
  for name in "${MGBA_SOURCES[@]}"; do files+=("$src/$name.c"); done
  "$CLANG" "${COMMON_FLAGS[@]}" -Os \
    -I "$NATIVE/mgba/include" -I "$src" \
    -DM_CORE_GB -DMINIMAL_CORE=2 -DDISABLE_THREADING \
    -Wno-everything \
    -o "$out" \
    "$NATIVE/libc/libc.c" \
    "$NATIVE/mgba_wrapper.c" \
    "${files[@]}"
  report "$out"
}

# SameBoy's Core without the debugger, cheats or rewind. Its boot ROMs (built
# with rgbds) are replaced by stand-ins in native/sameboy_wrapper.c.
SAMEBOY_SOURCES=(
  apu camera display gb joypad mbc memory printer random rumble save_state sgb
  sm83_cpu timing workboy
)

build_sameboy() {
  local src="$NATIVE/sameboy"
  local out="$OUT_DIR/sameboy.wasm"
  require "$src/Core/gb.c" sameboy
  local version
  version="$(sed -n 's/^VERSION := //p' "$src/version.mk")"
  local files=()
  for name in "${SAMEBOY_SOURCES[@]}"; do files+=("$src/Core/$name.c"); done
  "$CLANG" "${COMMON_FLAGS[@]}" -Os -I "$src" \
    -DGB_INTERNAL -DGB_DISABLE_DEBUGGER -DGB_DISABLE_CHEATS -DGB_DISABLE_CHEAT_SEARCH \
    -DGB_DISABLE_REWIND -DGB_DISABLE_TIMEKEEPING -D_GNU_SOURCE \
    -DGB_VERSION="\"$version\"" -DGB_COPYRIGHT_YEAR='"2026"' \
    -Wno-everything \
    -o "$out" \
    "$NATIVE/libc/libc.c" \
    "$NATIVE/sameboy_wrapper.c" \
    "${files[@]}"
  report "$out"
}

mkdir -p "$OUT_DIR"
targets=("$@")
[[ ${#targets[@]} -eq 0 ]] && targets=(sameboy binjgb mgba)
for target in "${targets[@]}"; do
  case "$target" in
    binjgb) build_binjgb ;;
    mgba) build_mgba ;;
    sameboy) build_sameboy ;;
    *) echo "Unknown core: $target" >&2; exit 1 ;;
  esac
done
