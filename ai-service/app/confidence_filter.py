"""
Confidence Filter - Filters detections based on confidence thresholds
Supports per-incident-type thresholds and temporal filtering
"""
import logging
from typing import Dict, List, Optional
from .yolo_detector import Detection

logger = logging.getLogger(__name__)

class ConfidenceFilter:
    def __init__(self, default_threshold: float = 0.3):
        self.default_threshold = default_threshold
        # Per-incident-type thresholds (can be configured via API)
        self.type_thresholds: Dict[str, float] = {
            "Fire": 0.4,
            "Smoke": 0.4,
            "Vehicle_Accident": 0.4,
            "Crowd_Formation": 0.3,
            "Flooded_Street": 0.4,
            "Road_Obstruction": 0.3,
            "Illegal_Dumping": 0.3,
            "Abandoned_Object": 0.3,
        }
        # Temporal tracking to avoid duplicate detections
        self.recent_detections: Dict[str, List[float]] = {}  # incident_type -> [timestamps]
        self.temporal_window = 5.0  # seconds
    
    def filter(self, detections: List[Detection]) -> List[Detection]:
        """Filter detections by confidence and temporal redundancy"""
        filtered = []
        
        for det in detections:
            # Get threshold for this type
            threshold = self.type_thresholds.get(
                det.incident_type, 
                self.default_threshold
            )
            
            # Confidence check
            if det.confidence < threshold:
                continue
            
            # Temporal redundancy check
            type_key = f"{det.camera_id}:{det.incident_type}"
            now = det.timestamp
            if type_key in self.recent_detections:
                recent_times = self.recent_detections[type_key]
                # Purge entries outside the window
                recent_times = [t for t in recent_times
                               if now - t < self.temporal_window]
                if recent_times:
                    # Still within window — skip, but keep window intact
                    self.recent_detections[type_key] = recent_times + [now]
                    continue
                self.recent_detections[type_key] = recent_times

            if type_key not in self.recent_detections:
                self.recent_detections[type_key] = []
            self.recent_detections[type_key].append(now)
            
            filtered.append(det)
        
        return filtered
    
    def set_type_threshold(self, incident_type: str, threshold: float):
        """Set confidence threshold for a specific incident type"""
        self.type_thresholds[incident_type] = max(0.0, min(1.0, threshold))
    
    def get_type_threshold(self, incident_type: str) -> float:
        return self.type_thresholds.get(incident_type, self.default_threshold)
