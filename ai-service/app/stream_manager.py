"""
Stream Manager - Manages multiple video streams (RTSP, HTTP, MP4, YouTube)
Supports connection pooling and reconnection
"""
import cv2
import logging
import threading
import time
from typing import Dict, Optional
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)

class StreamStatus(Enum):
    CONNECTING = "connecting"
    CONNECTED = "connected"
    DISCONNECTED = "disconnected"
    ERROR = "error"

@dataclass
class StreamInfo:
    camera_id: int
    source: str
    stream_type: str  # RTSP, HTTP, MP4
    status: StreamStatus
    fps: float
    frame_count: int
    last_frame_time: Optional[float]
    width: int
    height: int

class StreamManager:
    def __init__(self):
        self.streams: Dict[int, cv2.VideoCapture] = {}
        self.stream_info: Dict[int, StreamInfo] = {}
        self.locks: Dict[int, threading.Lock] = {}
        self._running = True
        self._reconnect_thread = threading.Thread(target=self._reconnect_loop, daemon=True)
        self._reconnect_thread.start()

    @staticmethod
    def _resolve_youtube_url(url: str) -> str:
        """Resolve a YouTube URL to a direct stream URL using yt-dlp."""
        try:
            import yt_dlp
            ydl_opts = {
                'format': 'best[ext=mp4]/best',
                'quiet': True,
                'no_warnings': True,
            }
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
                stream_url = info.get('url') or info.get('formats', [{}])[0].get('url', '')
                if not stream_url and info.get('formats'):
                    stream_url = info['formats'][-1].get('url', '')
                logger.info(f"YouTube URL resolved for {url}")
                return stream_url
        except Exception as e:
            logger.error(f"Failed to resolve YouTube URL {url}: {e}")
            return url
    
    def add_stream(self, camera_id: int, source: str, stream_type: str = "RTSP") -> bool:
        """Add a new video stream"""
        lock = threading.Lock()
        self.locks[camera_id] = lock

        if stream_type == "YOUTUBE":
            source = self._resolve_youtube_url(source)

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
                
                fps = cap.get(cv2.CAP_PROP_FPS)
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
    
    def get_frame(self, camera_id: int):
        """Get a frame from a stream"""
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
                    # Try to reconnect for live streams
                    if self.stream_info[camera_id].stream_type in ["RTSP", "HTTP", "YOUTUBE"]:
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
                if info.status in [StreamStatus.ERROR, StreamStatus.DISCONNECTED] and \
                   info.stream_type in ["RTSP", "HTTP", "YOUTUBE"]:
                    logger.info(f"Attempting to reconnect camera {camera_id}")
                    self.add_stream(camera_id, info.source, info.stream_type)
            time.sleep(5)
    
    def shutdown(self):
        self._running = False
        for camera_id in list(self.streams.keys()):
            self.remove_stream(camera_id)
