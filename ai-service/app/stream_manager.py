"""
Stream Manager - Manages multiple video streams (RTSP, HTTP, MP4, YouTube)
Supports connection pooling and reconnection
YouTube/online videos use yt-dlp Python API + ffmpeg subprocess for reliable frame extraction
"""
import cv2
import numpy as np
import logging
import threading
import time
import subprocess
import shutil
import sys
import os
from typing import Dict, Optional
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)

def _find_ffmpeg() -> Optional[str]:
    """Find ffmpeg binary: check PATH, then imageio-ffmpeg bundled binary."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if ffmpeg_bin:
        return ffmpeg_bin
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        pass
    for candidate in [
        os.path.expanduser("~/.local/bin/ffmpeg"),
        "/usr/local/bin/ffmpeg",
        "/usr/bin/ffmpeg",
        r"C:\ffmpeg\bin\ffmpeg.exe",
    ]:
        if os.path.isfile(candidate):
            return candidate
    return None


def _resolve_youtube_url(source: str) -> Optional[str]:
    """Use yt-dlp Python API to resolve a YouTube/online URL to a direct video stream URL."""
    try:
        import yt_dlp
    except ImportError:
        logger.error("yt_dlp Python package not installed")
        return None
    opts = {
        "format": "best[ext=mp4]/best",
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
    }
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(source, download=False)
            url = info.get("url")
            if not url and info.get("formats"):
                url = info["formats"][-1].get("url")
            return url
    except Exception as e:
        logger.error("yt-dlp failed to resolve URL: %s", e)
        return None


class StreamStatus(Enum):
    CONNECTING = "connecting"
    CONNECTED = "connected"
    DISCONNECTED = "disconnected"
    ERROR = "error"

@dataclass
class StreamInfo:
    camera_id: int
    source: str
    stream_type: str
    status: StreamStatus
    fps: float
    frame_count: int
    last_frame_time: Optional[float]
    width: int
    height: int


class FFmpegStreamReader:
    """Reads video frames from a URL via ffmpeg subprocess pipe.
    For YouTube URLs, resolves the direct stream URL first using yt-dlp Python API."""

    def __init__(self, source: str, width: int = 640, height: int = 480, fps: float = 15.0):
        self.source = source
        self.width = width
        self.height = height
        self.fps = fps
        self._proc: Optional[subprocess.Popen] = None
        self._lock = threading.Lock()
        self._start()

    def _start(self):
        ffmpeg_bin = _find_ffmpeg()
        if not ffmpeg_bin:
            logger.error("ffmpeg not found — install imageio-ffmpeg: pip install imageio-ffmpeg")
            return

        is_youtube = any(d in self.source for d in ["youtube.com", "youtu.be", "yt.be"])
        stream_url = self.source

        if is_youtube:
            resolved = _resolve_youtube_url(self.source)
            if not resolved:
                logger.error("Failed to resolve YouTube URL: %s", self.source)
                return
            stream_url = resolved
            logger.info("YouTube URL resolved to direct stream")

        ffmpeg_cmd = [
            ffmpeg_bin,
            "-re",
            "-i", stream_url,
            "-f", "rawvideo",
            "-pix_fmt", "bgr24",
            "-vf", f"scale={self.width}:{self.height}",
            "-r", str(self.fps),
            "-an",
            "-tune", "zerolatency",
            "-probesize", "32",
            "-analyzeduration", "0",
            "pipe:1",
        ]
        try:
            self._proc = subprocess.Popen(
                ffmpeg_cmd, stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                bufsize=self.width * self.height * 3,
            )
            logger.info("FFmpegStreamReader started for %s", "YouTube" if is_youtube else "direct URL")
        except Exception as e:
            logger.error("Failed to start ffmpeg: %s", e)

    def read(self) -> Optional[np.ndarray]:
        if not self._proc or not self._proc.stdout:
            return None
        frame_size = self.width * self.height * 3
        with self._lock:
            raw = self._proc.stdout.read(frame_size)
            if not raw or len(raw) < frame_size:
                return None
            frame = np.frombuffer(raw, dtype=np.uint8).reshape((self.height, self.width, 3))
            return frame.copy()

    def is_alive(self) -> bool:
        return self._proc is not None and self._proc.poll() is None

    def restart(self):
        self.stop()
        time.sleep(1)
        self._start()

    def stop(self):
        with self._lock:
            if self._proc:
                try:
                    self._proc.kill()
                    self._proc.wait(timeout=5)
                except Exception:
                    pass
                self._proc = None


class StreamManager:
    def __init__(self):
        self.streams: Dict[int, cv2.VideoCapture] = {}
        self.ffmpeg_readers: Dict[int, FFmpegStreamReader] = {}
        self.stream_info: Dict[int, StreamInfo] = {}
        self.locks: Dict[int, threading.Lock] = {}
        self._running = True
        self._reconnect_thread = threading.Thread(target=self._reconnect_loop, daemon=True)
        self._reconnect_thread.start()

    def add_stream(self, camera_id: int, source: str, stream_type: str = "RTSP") -> bool:
        """Add a new video stream"""
        lock = threading.Lock()
        self.locks[camera_id] = lock

        if stream_type == "YOUTUBE":
            return self._add_youtube_stream(camera_id, source, lock)

        with lock:
            try:
                cap = cv2.VideoCapture(source)
                if not cap.isOpened():
                    logger.error(f"Failed to open stream {source}")
                    self.stream_info[camera_id] = StreamInfo(
                        camera_id=camera_id, source=source, stream_type=stream_type,
                        status=StreamStatus.ERROR, fps=0, frame_count=0,
                        last_frame_time=None, width=0, height=0
                    )
                    return False

                fps = cap.get(cv2.CAP_PROP_FPS) or 15.0
                width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

                self.streams[camera_id] = cap
                self.stream_info[camera_id] = StreamInfo(
                    camera_id=camera_id, source=source, stream_type=stream_type,
                    status=StreamStatus.CONNECTED, fps=fps, frame_count=0,
                    last_frame_time=time.time(), width=width, height=height
                )
                logger.info(f"Stream {camera_id} connected: {source} ({width}x{height} @ {fps}fps)")
                return True
            except Exception as e:
                logger.error(f"Error adding stream {camera_id}: {e}")
                self.stream_info[camera_id] = StreamInfo(
                    camera_id=camera_id, source=source, stream_type=stream_type,
                    status=StreamStatus.ERROR, fps=0, frame_count=0,
                    last_frame_time=None, width=0, height=0
                )
                return False

    def _add_youtube_stream(self, camera_id: int, source: str, lock: threading.Lock) -> bool:
        """Add a YouTube/online video stream via yt-dlp + ffmpeg.
        Registers immediately and connects in background to avoid blocking the HTTP request."""
        width, height, fps = 640, 480, 15.0

        self.stream_info[camera_id] = StreamInfo(
            camera_id=camera_id, source=source, stream_type="YOUTUBE",
            status=StreamStatus.CONNECTING, fps=fps, frame_count=0,
            last_frame_time=None, width=width, height=height
        )

        def _connect():
            reader = FFmpegStreamReader(source, width=width, height=height, fps=fps)
            time.sleep(3)
            if not reader.is_alive():
                logger.error(f"FFmpeg reader failed to start for camera {camera_id}")
                reader.stop()
                self.stream_info[camera_id].status = StreamStatus.ERROR
                return
            self.ffmpeg_readers[camera_id] = reader
            self.stream_info[camera_id].status = StreamStatus.CONNECTED
            self.stream_info[camera_id].last_frame_time = time.time()
            logger.info(f"YouTube stream {camera_id} connected via ffmpeg")

        t = threading.Thread(target=_connect, daemon=True)
        t.start()
        logger.info(f"YouTube stream {camera_id} registration accepted, connecting in background")
        return True

    def get_frame(self, camera_id: int):
        """Get a frame from a stream"""
        if camera_id in self.ffmpeg_readers:
            reader = self.ffmpeg_readers.get(camera_id)
            if reader:
                frame = reader.read()
                if frame is not None:
                    self.stream_info[camera_id].frame_count += 1
                    self.stream_info[camera_id].last_frame_time = time.time()
                    return frame
                self.stream_info[camera_id].status = StreamStatus.DISCONNECTED
            return None

        if camera_id not in self.streams or camera_id not in self.locks:
            return None
        lock = self.locks[camera_id]
        with lock:
            try:
                cap = self.streams.get(camera_id)
                if cap is None or not cap.isOpened():
                    self.stream_info[camera_id].status = StreamStatus.ERROR
                    return None
                ret, frame = cap.read()
                if ret:
                    self.stream_info[camera_id].frame_count += 1
                    self.stream_info[camera_id].last_frame_time = time.time()
                    return frame
                else:
                    if self.stream_info[camera_id].stream_type in ["RTSP", "HTTP"]:
                        cap.release()
                        new_cap = cv2.VideoCapture(self.stream_info[camera_id].source)
                        if new_cap.isOpened():
                            self.streams[camera_id] = new_cap
                            ret, frame = new_cap.read()
                            if ret:
                                return frame
                    self.stream_info[camera_id].status = StreamStatus.DISCONNECTED
                    return None
            except Exception as e:
                logger.error(f"Error reading frame from camera {camera_id}: {e}")
                return None

    def remove_stream(self, camera_id: int):
        """Remove a stream"""
        if camera_id in self.ffmpeg_readers:
            self.ffmpeg_readers[camera_id].stop()
            del self.ffmpeg_readers[camera_id]
            if camera_id in self.stream_info:
                del self.stream_info[camera_id]
            if camera_id in self.locks:
                del self.locks[camera_id]
            return

        if camera_id in self.locks:
            with self.locks[camera_id]:
                if camera_id in self.streams:
                    self.streams[camera_id].release()
                    del self.streams[camera_id]
                if camera_id in self.stream_info:
                    del self.stream_info[camera_id]
            del self.locks[camera_id]

    def get_stream_info(self, camera_id: int) -> Optional[StreamInfo]:
        return self.stream_info.get(camera_id)

    def get_all_stream_info(self) -> Dict[int, StreamInfo]:
        return self.stream_info.copy()

    def _reconnect_loop(self):
        """Background thread to reconnect failed streams"""
        while self._running:
            for camera_id, info in list(self.stream_info.items()):
                if info.status in [StreamStatus.ERROR, StreamStatus.DISCONNECTED]:
                    logger.info(f"Attempting to reconnect camera {camera_id}")
                    if info.stream_type == "YOUTUBE":
                        reader = self.ffmpeg_readers.get(camera_id)
                        if reader:
                            reader.restart()
                            time.sleep(3)
                            if reader.is_alive():
                                info.status = StreamStatus.CONNECTED
                    elif info.stream_type in ["RTSP", "HTTP"]:
                        self.add_stream(camera_id, info.source, info.stream_type)
            time.sleep(10)

    def shutdown(self):
        self._running = False
        for camera_id in list(self.ffmpeg_readers.keys()):
            self.remove_stream(camera_id)
        for camera_id in list(self.streams.keys()):
            self.remove_stream(camera_id)
