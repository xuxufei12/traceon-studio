from .base import BaseSVGEngine


class MockEngine(BaseSVGEngine):
    def load(self, path, device, precision):
        self.device, self.precision, self.loaded = "mock", "test", True

    def stream_generate(self, image, config):
        chunks = [
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">',
            '<rect width="1024" height="1024" fill="#7f7f7f"/>',
            '<g id="contours">',
        ]
        for i in range(24):
            chunks.append(
                f'<path d="M100 {350 + i * 12} Q480 {80 + i * 8} 924 {410 + i * 12}" '
                'fill="none" stroke="#337088" stroke-width="5"/>'
            )
        chunks += [
            "</g>",
            '<text x="300" y="620" fill="#19394b" font-size="48">TraceOn</text>',
            "</svg>",
        ]
        for count, chunk in enumerate(chunks, 1):
            if self.stop.wait(0.045):
                break
            yield chunk, count

    def unload(self):
        self.loaded = False
