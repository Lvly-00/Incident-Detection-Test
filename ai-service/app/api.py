"""
AI Service API - FastAPI application exposing AI capabilities
"""
import logging
import cv2
import numpy as np
import base64
import json
import time
from typing import Dict, List, Optional
from fastapi import FastAPI, HTTPException, BackgroundTasks, File, UploadFile, Form, Depends, Security
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse, Response
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, Field
from decouple import config

from .model_loader import ModelLoader
from .stream_manager import StreamManager
from .frame_processor import FrameProcessor
from .yolo_detector import YOLODetector, Detection
from .confidence_filter import ConfidenceFilter
from .incident_generator import IncidentGenerator
from .recommendation_engine import RecommendationEngine
from .fire_detector import SimpleFireDetector
from .gun_detector import GunDetector
from .road_obstruction_detector import RoadObstructionDetector

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="AI CCTV Detection Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Key authentication
API_KEY = config("AI_SERVICE_API_KEY", default="ai-service-key")
api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)

async def verify_api_key(api_key: str = Security(api_key_header)):
    if api_key != API_KEY:
        raise HTTPException(status_code=403, detail="Invalid or missing API key")
    return api_key

# Initialize components
model_loader = ModelLoader()
stream_manager = StreamManager()
frame_processor = FrameProcessor()
detector = YOLODetector(model_loader.get_model(), model_loader.get_conf_threshold())
confidence_filter = ConfidenceFilter()
incident_generator = IncidentGenerator()
recommendation_engine = RecommendationEngine()
fire_detector = SimpleFireDetector()
gun_detector = GunDetector()
road_obstruction_detector = RoadObstructionDetector()

# Detection state
active_detections: Dict[int, List[Detection]] = {}
detection_enabled: Dict[int, bool] = {}

# Pydantic models
class CameraAddRequest(BaseModel):
    camera_id: int
    source: str
    stream_type: str = "RTSP"

class DetectionResponse(BaseModel):
    camera_id: int
    incident_type: str
    confidence: float
    bbox: List[float]
    timestamp: float
    crowd_size: Optional[int] = None

class IncidentCreateResponse(BaseModel):
    incident_id: Optional[int]
    detection_id: Optional[int]
    success: bool
    message: str

class RecommendationRequest(BaseModel):
    incident_id: int
    incident_type: str
    severity: str = "Medium"
    confidence_score: float = 0.5
    duration: Optional[float] = None
    crowd_size: Optional[int] = None
    location_lat: Optional[float] = None
    location_lng: Optional[float] = None

class ConfigUpdateRequest(BaseModel):
    confidence_threshold: Optional[float] = None
    type_thresholds: Optional[Dict[str, float]] = None

# API Endpoints
@app.get("/health")
def health_check():
    return {"status": "healthy", "service": "ai-detection-service"}

@app.post("/cameras/register")
def register_camera(request: CameraAddRequest, _: str = Depends(verify_api_key)):
    """Register a camera for AI processing"""
    success = stream_manager.add_stream(request.camera_id, request.source, request.stream_type)
    if success:
        detection_enabled[request.camera_id] = True
        return {"status": "connected", "camera_id": request.camera_id}
    return JSONResponse(
        status_code=400,
        content={"status": "error", "message": f"Failed to connect to stream: {request.source}"}
    )

@app.post("/cameras/{camera_id}/deregister")
def deregister_camera(camera_id: int, _: str = Depends(verify_api_key)):
    """Remove a camera from AI processing"""
    stream_manager.remove_stream(camera_id)
    detection_enabled.pop(camera_id, None)
    active_detections.pop(camera_id, None)
    return {"status": "removed", "camera_id": camera_id}

@app.get("/cameras")
def list_cameras(_: str = Depends(verify_api_key)):
    """List all registered cameras"""
    info = stream_manager.get_all_stream_info()
    result = []
    for cam_id, cam_info in info.items():
        result.append({
            "camera_id": cam_id,
            "source": cam_info.source,
            "stream_type": cam_info.stream_type,
            "status": cam_info.status.value,
            "fps": cam_info.fps,
            "resolution": f"{cam_info.width}x{cam_info.height}",
            "enabled": detection_enabled.get(cam_id, False),
        })
    return result

@app.get("/cameras/{camera_id}/frame")
def get_camera_frame(camera_id: int, _: str = Depends(verify_api_key)):
    """Get current frame from a camera"""
    frame = stream_manager.get_frame(camera_id)
    if frame is None:
        raise HTTPException(status_code=404, detail="No frame available")
    
    _, buffer = cv2.imencode('.jpg', frame)
    return StreamingResponse(
        iter([buffer.tobytes()]),
        media_type="image/jpeg"
    )

@app.get("/cameras/{camera_id}/detect")
def detect_on_camera(camera_id: int, _: str = Depends(verify_api_key)):
    """Run detection on a single camera frame"""
    frame = stream_manager.get_frame(camera_id)
    if frame is None:
        raise HTTPException(status_code=404, detail="No frame available")
    
    processed = frame_processor.preprocess(frame)
    detections = detector.detect(processed, camera_id)
    filtered = confidence_filter.filter(detections)
    fire_obs = fire_detector.detect(processed, camera_id, filtered)
    gun_obs = gun_detector.detect(processed, camera_id, filtered)
    road_obs = road_obstruction_detector.detect(processed, camera_id, filtered)
    inferred = _infer_incidents(filtered, camera_id)
    all_detections = fire_obs + gun_obs + road_obs + inferred

    # Remap bbox from padded 640x640 to original frame coords
    for d in all_detections:
        d.bbox = frame_processor.remap_bbox(d.bbox)

    return [
        {
            "camera_id": camera_id,
            "incident_type": d.incident_type,
            "confidence": d.confidence,
            "bbox": d.bbox,
            "timestamp": d.timestamp,
            "crowd_size": getattr(d, 'crowd_size', None),
        }
        for d in all_detections
    ]


def _bbox_iou(a, b):
    """IoU of two bboxes [x1,y1,x2,y2]."""
    x1 = max(a[0], b[0]); y1 = max(a[1], b[1])
    x2 = min(a[2], b[2]); y2 = min(a[3], b[3])
    inter = max(0, x2 - x1) * max(0, y2 - y1)
    area_a = (a[2]-a[0]) * (a[3]-a[1])
    area_b = (b[2]-b[0]) * (b[3]-b[1])
    return inter / (area_a + area_b - inter + 1e-6)


# Temporal accident tracking: camera_id -> streak count
_accident_streak: Dict[int, int] = {}


def _infer_incidents(yolo_detections: List[Detection], camera_id: int) -> List[Detection]:
    """Infer higher-level incident types from YOLO detections."""
    extras = []
    vehicles = [d for d in yolo_detections if d.incident_type in {"Car", "Truck", "Bus", "Motorcycle"}]
    persons = [d for d in yolo_detections if d.incident_type == "Person"]
    timestamp = time.time()

    has_accident = False

    # Vehicle_Accident: 2+ vehicles with significant overlap
    if len(vehicles) >= 2:
        for i in range(len(vehicles)):
            for j in range(i + 1, len(vehicles)):
                iou = _bbox_iou(vehicles[i].bbox, vehicles[j].bbox)
                if iou > 0.15:
                    has_accident = True
                    x1 = min(vehicles[i].bbox[0], vehicles[j].bbox[0])
                    y1 = min(vehicles[i].bbox[1], vehicles[j].bbox[1])
                    x2 = max(vehicles[i].bbox[2], vehicles[j].bbox[2])
                    y2 = max(vehicles[i].bbox[3], vehicles[j].bbox[3])
                    conf = round(min(0.95, (vehicles[i].confidence + vehicles[j].confidence) / 2 + iou * 0.3), 3)
                    extras.append(Detection(
                        camera_id=camera_id, incident_type="Vehicle_Accident",
                        confidence=conf, bbox=[x1, y1, x2, y2], timestamp=timestamp,
                    ))
                    logger.info("Camera %d: Vehicle_Accident inferred (iou=%.2f, conf=%.3f)", camera_id, iou, conf)
                    break
            if extras:
                break

    # Vehicle + person in close proximity
    if not extras and len(vehicles) >= 1 and len(persons) >= 1:
        for v in vehicles:
            for p in persons:
                iou = _bbox_iou(v.bbox, p.bbox)
                if iou > 0.05:
                    has_accident = True
                    x1 = min(v.bbox[0], p.bbox[0]); y1 = min(v.bbox[1], p.bbox[1])
                    x2 = max(v.bbox[2], p.bbox[2]); y2 = max(v.bbox[3], p.bbox[3])
                    conf = round(min(0.9, (v.confidence + p.confidence) / 2), 3)
                    extras.append(Detection(
                        camera_id=camera_id, incident_type="Vehicle_Accident",
                        confidence=conf, bbox=[x1, y1, x2, y2], timestamp=timestamp,
                    ))
                    logger.info("Camera %d: Vehicle_Accident inferred (vehicle+person, conf=%.3f)", camera_id, conf)
                    break
            if extras:
                break

    # Temporal confirmation: require 2+ consecutive frames with accident condition
    if has_accident:
        streak = _accident_streak.get(camera_id, 0) + 1
        _accident_streak[camera_id] = streak
        if streak < 2:
            extras.clear()
            logger.info("Camera %d: Vehicle_Accident pending \u2014 streak=%d", camera_id, streak)
    else:
        _accident_streak[camera_id] = 0

    # Crowd_Formation: 8+ persons
    if len(persons) >= 8:
        xs = [p.bbox[0] for p in persons] + [p.bbox[2] for p in persons]
        ys = [p.bbox[1] for p in persons] + [p.bbox[3] for p in persons]
        conf = round(min(0.85, 0.3 + len(persons) * 0.1), 3)
        extras.append(Detection(
            camera_id=camera_id, incident_type="Crowd_Formation",
            confidence=conf, bbox=[min(xs), min(ys), max(xs), max(ys)],
            timestamp=timestamp, crowd_size=len(persons),
        ))
        logger.info("Camera %d: Crowd_Formation inferred (%d persons, conf=%.3f)", camera_id, len(persons), conf)

    return extras


@app.post("/detect/frame", response_model=List[DetectionResponse])
async def detect_frame(file: UploadFile = File(...), camera_id: int = Form(...), _: str = Depends(verify_api_key)):
    """Run detection on an uploaded frame"""
    if camera_id <= 0:
        raise HTTPException(status_code=400, detail="Valid camera_id (> 0) is required")
    contents = await file.read()
    nparr = np.frombuffer(contents, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    
    if frame is None:
        raise HTTPException(status_code=400, detail="Invalid image file")
    
    processed = frame_processor.preprocess(frame)
    detections = detector.detect(processed, camera_id=camera_id)
    filtered = confidence_filter.filter(detections)
    fire_obs = fire_detector.detect(processed, camera_id=camera_id, yolo_detections=filtered)
    gun_obs = gun_detector.detect(processed, camera_id=camera_id, yolo_detections=filtered)
    road_obs = road_obstruction_detector.detect(processed, camera_id=camera_id, yolo_detections=filtered)
    inferred = _infer_incidents(filtered, camera_id)
    all_detections = fire_obs + gun_obs + road_obs + inferred

    # Remap bbox from padded 640x640 to original frame coords
    for d in all_detections:
        d.bbox = frame_processor.remap_bbox(d.bbox)
    
    return [
        DetectionResponse(
            camera_id=d.camera_id,
            incident_type=d.incident_type,
            confidence=d.confidence,
            bbox=d.bbox,
            timestamp=d.timestamp,
            crowd_size=getattr(d, 'crowd_size', None),
        )
        for d in all_detections
    ]

@app.post("/incidents/create", response_model=IncidentCreateResponse)
def create_incident_from_detection(request: RecommendationRequest, _: str = Depends(verify_api_key)):
    """Create an incident from detection data (simulated)"""
    try:
        # Create a simulated detection
        detection = Detection(
            camera_id=0,
            incident_type=request.incident_type,
            confidence=request.confidence_score,
            bbox=[0, 0, 100, 100],
            timestamp=time.time(),
        )
        
        incident_id = incident_generator.create_incident(detection)
        
        if incident_id:
            return IncidentCreateResponse(
                incident_id=incident_id,
                detection_id=None,
                success=True,
                message=f"Incident created successfully"
            )
        else:
            return IncidentCreateResponse(
                incident_id=None,
                detection_id=None,
                success=False,
                message="Failed to create incident"
            )
    except Exception as e:
        return IncidentCreateResponse(
            incident_id=None,
            detection_id=None,
            success=False,
            message=str(e)
        )

@app.post("/recommendations/generate")
def generate_recommendations(request: RecommendationRequest, _: str = Depends(verify_api_key)):
    """Generate recommendations for an incident"""
    incident_data = {
        'id': request.incident_id,
        'incident_type': request.incident_type,
        'severity': request.severity,
        'confidence_score': request.confidence_score,
        'duration': request.duration,
        'crowd_size': request.crowd_size,
        'location_lat': request.location_lat,
        'location_lng': request.location_lng,
    }
    
    recommendations = recommendation_engine.generate_recommendations(incident_data)
    
    return {
        "incident_id": request.incident_id,
        "recommendations": recommendations,
        "count": len(recommendations),
    }

@app.get("/stream/{camera_id}/video")
def stream_video(camera_id: int):
    """Stream MJPEG video from a camera"""
    def generate():
        while True:
            frame = stream_manager.get_frame(camera_id)
            if frame is not None:
                _, buffer = cv2.imencode('.jpg', frame)
                yield (
                    b'--frame\r\n'
                    b'Content-Type: image/jpeg\r\n\r\n' + buffer.tobytes() + b'\r\n'
                )
            time.sleep(0.03)
    
    return StreamingResponse(
        generate(),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )


@app.get("/cameras/{camera_id}/frame")
def get_frame(camera_id: int):
    """Get a single frame as JPEG from a camera stream"""
    frame = stream_manager.get_frame(camera_id)
    if frame is None:
        raise HTTPException(status_code=404, detail="No frame available")
    _, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return Response(content=buffer.tobytes(), media_type="image/jpeg")


@app.post("/config")
def update_config(request: ConfigUpdateRequest, _: str = Depends(verify_api_key)):
    """Update AI service configuration"""
    if request.confidence_threshold is not None:
        model_loader.set_conf_threshold(request.confidence_threshold)
        detector.confidence_threshold = request.confidence_threshold
    
    if request.type_thresholds:
        for incident_type, threshold in request.type_thresholds.items():
            confidence_filter.set_type_threshold(incident_type, threshold)
    
    return {"status": "updated"}

@app.get("/config")
def get_config(_: str = Depends(verify_api_key)):
    """Get current AI service configuration"""
    return {
        "confidence_threshold": model_loader.get_conf_threshold(),
        "type_thresholds": {
            incident_type: confidence_filter.get_type_threshold(incident_type)
            for incident_type in [
                "Fire", "Smoke", "Vehicle_Accident", "Crowd_Formation",
                "Flooded_Street", "Road_Obstruction", "Gun"
            ]
        },
    }

@app.on_event("shutdown")
def shutdown():
    stream_manager.shutdown()
