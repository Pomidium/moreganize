#!/bin/sh
# Builds src/scanner/core.js and core.wasm from the OSS-DocumentScanner C++ core (MIT) and opencv-mobile.
# Needs git, curl, unzip, python3. Everything it fetches goes under $WORK (default: ~/.cache/moreganize-scanner).
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=${WORK:-$HOME/.cache/moreganize-scanner}
EMSDK_DIR=${EMSDK_DIR:-$WORK/emsdk}
SCANNER_SRC=${SCANNER_SRC:-$WORK/OSS-DocumentScanner}
OPENCV=${OPENCV:-$WORK/opencv-mobile-4.14.0-webassembly/basic}
mkdir -p "$WORK"
# Emscripten 6.0.12 exactly: the prebuilt OpenCV was built with it, and a newer one lays out std::vector differently.
[ -f "$EMSDK_DIR/emsdk_env.sh" ] || git clone --depth 1 https://github.com/emscripten-core/emsdk.git "$EMSDK_DIR"
"$EMSDK_DIR/emsdk" install 6.0.12 >/dev/null && "$EMSDK_DIR/emsdk" activate 6.0.12 >/dev/null
. "$EMSDK_DIR/emsdk_env.sh" >/dev/null 2>&1
if [ ! -d "$SCANNER_SRC/cpp/src" ]; then
  git clone https://github.com/ossappscollective/OSS-DocumentScanner "$SCANNER_SRC"
  git -C "$SCANNER_SRC" checkout -q dea59f4
fi
if [ ! -d "$OPENCV/lib" ]; then
  curl -sL -o "$WORK/opencv.zip" https://github.com/nihui/opencv-mobile/releases/download/v38/opencv-mobile-4.14.0-webassembly.zip
  unzip -q -o "$WORK/opencv.zip" -d "$WORK"
fi
S=$SCANNER_SRC/cpp/src
em++ -O2 -std=c++17 -I"$S/include" -I"$S" -I"$OPENCV/include/opencv4" \
  "$HERE/scan.cpp" "$S/DocumentDetector.cpp" "$S/WhitePaperTransform.cpp" "$S/WhitePaperTransform2.cpp" "$S/ColorSimplificationTransform.cpp" "$S/Utils.cpp" \
  "$OPENCV/lib/libopencv_photo.a" "$OPENCV/lib/libopencv_imgproc.a" "$OPENCV/lib/libopencv_core.a" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=8MB -sINITIAL_MEMORY=64MB \
  -sEXPORTED_FUNCTIONS=_mg_detect,_mg_crop,_malloc,_free -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAP32,HEAPF32 \
  -o "$HERE/../src/scanner/core.js"
ls -la "$HERE/../src/scanner/core.js" "$HERE/../src/scanner/core.wasm"
