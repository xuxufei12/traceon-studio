from abc import ABC, abstractmethod
from threading import Event
from typing import Iterator
from PIL.Image import Image


class BaseSVGEngine(ABC):
    def __init__(self):
        self.loaded = False
        self.device, self.precision = "cpu", "fp32"
        self.stop = Event()

    @abstractmethod
    def load(self, path, device: str, precision: str): ...

    @abstractmethod
    def stream_generate(
        self, image: Image, config: dict
    ) -> Iterator[tuple[str, int]]: ...

    @abstractmethod
    def unload(self): ...

    def cancel(self):
        self.stop.set()
