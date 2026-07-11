"""
Road Obstruction Detector - Detects fallen objects, debris, or obstacles on the road.
Uses color analysis and contour detection in the lower portion of the frame.
"""
import cv2
import numpy as np
import logging
import time
from typing import List
from .yolo_detector import Detection

logger = logging.getLogger(__name__)


class RoadObstructionDetector:
    ROAD_MIN_PCT = 0.03
    VEHICLE_TYPES = {"Car", "Truck", "Bus", "Motorcycle"}

    def __init__(self):
        self._consecutive: dict[int, int] = {}

    def detect(self, frame: np.ndarray, camera_id: int, yolo_detections: List[Detection] = None) -> List[Detection]:
        if frame is None:
            return []
        detections = []
        h, w = frame.shape[:2]
        road_region = frame[int(h * 0.4):, :]
        rh, rw = road_region.shape[:2]
        if rh == 0 or rw == 0:
            return []
        hsv = cv2.cvtColor(road_region, cv2.COLOR_BGR2HSV)

        gray = cv2.cvtColor(road_region, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 50, 150)
        edges = cv2.dilate(edges, None, iterations=2)
        edges = cv2.erode(edges, None, iterations=1)

        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        vehicle_boxes = []
        if yolo_detections:
            for d in yolo_detections:
                if d.incident_type in self.VEHICLE_TYPES:
                    x1, y1, x2, y2 = [int(v) for v in d.bbox]
                    y1 = max(0, y1 - int(h * 0.4))
                    y2 = max(0, y2 - int(h * 0.4))
                    vehicle_boxes.append((x1, y1, x2, y2))

        obstruction_contours = []
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area < 800 or area > (rh * rw * 0.15):
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            if bw < 15 or bh < 15:
                continue
            overlap = False
            for vx1, vy1, vx2, vy2 in vehicle_boxes:
                ix1 = max(x, vx1)
                iy1 = max(y, vy1)
                ix2 = min(x + bw, vx2)
                iy2 = min(y + bh, vy2)
                if ix2 > ix1 and iy2 > iy1:
                    inter = (ix2 - ix1) * (iy2 - iy1)
                    obj_area = bw * bh
                    if inter / obj_area > 0.3:
                        overlap = True
                        break
            if not overlap:
                obstruction_contours.append(cnt)

        if obstruction_contours:
            all_x, all_y, all_x2, all_y2 = [], [], [], []
            for cnt in obstruction_contours:
                x, y, bw, bh = cv2.boundingRect(cnt)
                all_x.append(x)
                all_y.append(y + int(h * 0.4))
                all_x2.append(x + bw)
                all_y2.append(y + bh + int(h * 0.4))
            total_area = sum(cv2.contourArea(c) for c in obstruction_contours)
            road_area = rh * rw
            ratio = total_area / road_area

            key = f"{camera_id}:obstruction"
            self._consecutive[key] = self._consecutive.get(key, 0) + 1
            if self._consecutive[key] < 2:
                logger.info("Camera %d: Road_Obstruction candidate pending (consecutive=%d)", camera_id, self._consecutive[key])
                return []

            confidence = round(min(0.85, 0.3 + ratio * 0.5), 3)
            detections.append(Detection(
                camera_id=camera_id,
                incident_type="Road_Obstruction",
                confidence=confidence,
                bbox=[float(min(all_x)), float(min(all_y)), float(max(all_x2)), float(max(all_y2))],
                timestamp=time.time(),
            ))
            logger.info("Camera %d: Road_Obstruction detected, %.2f%% of road, conf=%.3f", camera_id, ratio * 100, confidence)
        else:
            key = f"{camera_id}:obstruction"
            self._consecutive[key] = 0

        return detections
