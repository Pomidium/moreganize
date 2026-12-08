// The scanner's way in from JavaScript: three plain functions over the OSS-DocumentScanner core.
// Images cross as RGBA bytes; the core works in BGR.
#include <DocumentDetector.h>
#include <opencv2/imgproc/imgproc.hpp>
#include <emscripten/emscripten.h>
#include <cstdlib>
#include <cstring>

extern "C" {

// Find the sheet. Writes its corners (top-left, top-right, bottom-right, bottom-left; x then y) and returns 1, or returns 0.
EMSCRIPTEN_KEEPALIVE int mg_detect(unsigned char *rgba, int width, int height, int *corners) {
    try {
        cv::Mat src(height, width, CV_8UC4, rgba);
        cv::Mat bgr;
        cv::cvtColor(src, bgr, cv::COLOR_RGBA2BGR);
        detector::DocumentDetector d(bgr, 500, 0); // works on a copy 500 px on its long side: enough for corners within about 1% of the picture
        std::vector<std::vector<cv::Point>> found = d.scanPoint();
        if (found.empty() || found[0].size() != 4) return 0;
        for (int i = 0; i < 4; i++) { corners[2 * i] = found[0][i].x; corners[2 * i + 1] = found[0][i].y; }
        return 1;
    } catch (...) { return 0; }
}

// Flatten the four-cornered sheet into an upright page of outWidth x outHeight; clean = 1 applies the white-paper cleanup.
// Returns RGBA bytes the caller frees, or 0.
EMSCRIPTEN_KEEPALIVE unsigned char *mg_crop(unsigned char *rgba, int width, int height, float *corners, int outWidth, int outHeight, int clean) {
    try {
        cv::Mat src(height, width, CV_8UC4, rgba);
        cv::Mat bgr;
        cv::cvtColor(src, bgr, cv::COLOR_RGBA2BGR);
        std::vector<cv::Point2f> from = { {corners[0], corners[1]}, {corners[2], corners[3]}, {corners[6], corners[7]}, {corners[4], corners[5]} };
        std::vector<cv::Point2f> to = { {0, 0}, {(float)outWidth, 0}, {0, (float)outHeight}, {(float)outWidth, (float)outHeight} };
        cv::Mat page = cv::Mat::zeros(outHeight, outWidth, bgr.type());
        cv::warpPerspective(bgr, page, cv::getPerspectiveTransform(from, to), page.size());
        if (clean) detector::DocumentDetector::applyTransforms(page, "whitepaper", false);
        cv::Mat out;
        cv::cvtColor(page, out, page.channels() == 1 ? cv::COLOR_GRAY2RGBA : cv::COLOR_BGR2RGBA);
        unsigned char *bytes = (unsigned char *)malloc((size_t)outWidth * outHeight * 4);
        if (!bytes) return 0;
        memcpy(bytes, out.data, (size_t)outWidth * outHeight * 4);
        return bytes;
    } catch (...) { return 0; }
}

}
