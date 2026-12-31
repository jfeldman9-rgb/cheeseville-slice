#!/bin/sh
# Rebuild the single-threaded web module with Emscripten 6.0.13 (the
# JoltPhysics.js 1.1.2 CI toolchain), CMake 3.31 and Ninja. Source
# emsdk_env.sh first. No third-party source tree is needed at runtime.
set -eu
: "${EMSDK:?Source emsdk_env.sh first}"
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
fetch_commit() {
    git init --quiet "$1"
    git -C "$1" fetch --quiet --depth=1 "$2" "$3"
    git -C "$1" checkout --quiet FETCH_HEAD
}
fetch_commit upstream-jolt https://github.com/jrouwe/JoltPhysics.js.git 4a180925b90660a19b75ae576bd8abca6673bf71
# Jolt 5.7.0 revision pinned in upstream-jolt/CMakeLists.txt.
fetch_commit jph https://github.com/jrouwe/JoltPhysics.git 1a14e5e68d25c425a70fd1f04dcad21339176615
cmake -S upstream-jolt -B build -G Ninja -DCMAKE_BUILD_TYPE=Distribution \
    -DFETCHCONTENT_SOURCE_DIR_JOLTPHYSICS="$work/jph" \
    -DCMAKE_CXX_FLAGS="-flto -fvisibility=hidden" -DCROSS_PLATFORM_DETERMINISTIC=ON
cmake --build build --target Jolt --parallel "${JOBS:-3}"
# Match the target's defines. Bind JoltJS.h directly instead of generating
# all of JoltJS.idl, and give the small Gate world a fixed 16 MiB heap.
em++ -std=c++17 -flto -Os -ffp-contract=off -fno-exceptions -fno-rtti -fvisibility=hidden \
    -DNDEBUG -DJPH_CROSS_PLATFORM_DETERMINISTIC -DJPH_OBJECT_LAYER_BITS=32 \
    -DJPH_DISABLE_CUSTOM_ALLOCATOR -DJPH_USE_CPU_COMPUTE --no-entry \
    -sENVIRONMENT=web -sMODULARIZE=1 -sEXPORT_NAME=Jolt -sEXPORT_ES6=1 \
    -sFILESYSTEM=0 -sSTACK_SIZE=1048576 -sINITIAL_MEMORY=16777216 \
    -sEXPORTED_RUNTIME_METHODS=HEAPF32 -sALLOW_MEMORY_GROWTH=0 \
    -Iupstream-jolt -Ijph "$here/bridge.cpp" build/_deps/joltphysics-build/libJolt.a -o jolt.js
cp upstream-jolt/LICENSE "$here/LICENSE"
cp jph/LICENSE "$here/LICENSE-JoltPhysics"
chmod 644 jolt.wasm
cp jolt.js jolt.wasm "$here/"
# The compiled module includes runtime code from this SDK.
sdk="$EMSDK/upstream/emscripten"
{
    printf 'Emscripten 6.0.13 (MIT)\n\n'
    sed -n '16,34p' "$sdk/LICENSE"
    printf '\nmusl 1.2.6\n\n'
    cat "$sdk/system/lib/libc/musl/COPYRIGHT"
    printf '\ndlmalloc 2.8.6\n\n'
    sed -n '52,55p' "$sdk/system/lib/dlmalloc.c"
    printf '\nLLVM runtime (libc++, libc++abi, compiler-rt)\n\n'
    sed -n '1,222p' "$sdk/system/lib/libcxx/LICENSE.TXT"
} | sed 's/[[:space:]]*$//' > "$here/LICENSE-runtime"
