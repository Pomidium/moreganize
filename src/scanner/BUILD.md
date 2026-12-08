# Scanner core in the browser: checked 2026-12-07

To rebuild: `sh src/scanner/build.sh` (fetches what it needs under ~/.cache/moreganize-scanner, writes src/scanner/core.js and core.wasm).
The notes below are the first trial that showed it works.

The C++ core of OSS-DocumentScanner (MIT) compiles to WebAssembly unchanged and runs.

Checked: a synthetic photo of a tilted sheet with corners drawn at (260,220) (980,300) (900,1380) (180,1260).
Found:   (267,229) (981,309) (891,1381) (187,1259): within 10 px on a 1200x1600 image, in 0.28 s under Node.
The "whitepaper" cleanup ran on the same image. The program is 1.7 MB.
Not checked: a real camera photo, Safari on the iPad, text recognition (Tesseract).

Recipe:
1. Emscripten 6.0.12 exactly (emsdk install 6.0.12). The prebuilt OpenCV below was built with it; a newer
   Emscripten lays out std::vector differently and the program crashes in findContours.
2. OpenCV: opencv-mobile-4.14.0-webassembly.zip from github.com/nihui/opencv-mobile release v38, folder `basic`.
3. Sources: cpp/src/{DocumentDetector,WhitePaperTransform,WhitePaperTransform2,ColorSimplificationTransform,Utils}.cpp
   with -Icpp/src/include -Icpp/src -I<opencv>/include/opencv4, -O2 -std=c++17.
4. Link with libopencv_{highgui,photo,imgproc,core}.a, -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=8MB.
Entry points used: detector::DocumentDetector(img, 300, 0).scanPointToJSON() and
DocumentDetector::applyTransforms(img, "whitepaper").
