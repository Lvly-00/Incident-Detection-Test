"""
Gun Detector - Detects potential firearms using shape and color analysis.
For production use a custom YOLO model trained on weapon data.
"""
import cv2
import numpy as np
import logging
import time
from typing import List
from .yolo_detector import Detection

logger = logging.getLogger(__name__)


class GunDetector:
    DARK_LOWER = np.array([0, 0, 0])
    DARK_UPPER = np.array([180, 255, 80])

    def __init__(self):
        self._consecutive: dict[int, int] = {}

    def detect(self, frame: np.ndarray, camera_id: int, yolo_detections: List[Detection] = None) -> List[Detection]:
        if frame is None:
            return []
        detections = []
        h, w = frame.shape[:2]
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

        dark_mask = cv2.inRange(hsv, self.DARK_LOWER, self.DARK_UPPER)
        dark_mask = cv2.erode(dark_mask, None, iterations=1)
        dark_mask = cv2.dilate(dark_mask, None, iterations=2)

        contours, _ = cv2.findContours(dark_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        persons = []
        if yolo_detections:
            persons = [d for d in yolo_detections if d.incident_type == "Person"]

        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < 100 or area > 5000:
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            if bw == 0 or bh == 0:
                continue
            aspect = max(bw, bh) / min(bw, bh)
            if aspect < 2.0:
                continue
            extent = area / (bw * bh)
            if extent < 0.3:
                continue
            if bh > bw and aspect < 2.5:
                continue
            cx, cy = x + bw // 2, y + bh // 2
            near_person = False
            for p in persons:
                px1, py1, px2, py2 = [int(v) for v in p.bbox]
                pad = 40
                if (px1 - pad) <= cx <= (px2 + pad) and (py1 - pad) <= cy <= (py2 + pad):
                    near_person = True
                    break
            if not near_person:
                continue
            key = f"{camera_id}:gun"
            self._consecutive[key] = self._consecutive.get(key, 0) + 1
            if self._consecutive[key] < 2:
                logger.info("Camera %d: Gun candidate pending (consecutive=%d)", camera_id, self._consecutive[key])
                continue
            confidence = round(min(0.85, 0.4 + (self._consecutive[key] - 2) * 0.05), 3)
            detections.append(Detection(
                camera_id=camera_id,
                incident_type="Gun",
                confidence=confidence,
                bbox=[float(x), float(y), float(x + bw), float(y + bh)],
                timestamp=time.time(),
            ))
            logger.info("Camera %d: Gun detected, conf=%.3f, consecutive=%d", camera_id, confidence, self._consecutive[key])

        if not detections:
            key = f"{camera_id}:gun"
            self._consecutive[key] = 0

        return detections
