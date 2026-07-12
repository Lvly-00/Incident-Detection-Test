"""
Model Loader - Singleton pattern for YOLOv11 model loading
Lazy-loads model on first use to reduce startup memory on free tier.
"""
import logging
from threading import Lock
from decouple import config

logger = logging.getLogger(__name__)

class ModelLoader:
    _instance = None
    _lock = Lock()
    
    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
                    cls._instance._initialized = False
        return cls._instance
    
    def __init__(self):
        if self._initialized:
            return
        self._initialized = True
        self.model_path = config('YOLO_MODEL_PATH', default='yolo11n.pt')
        self.model = None
        self.device = config('DEVICE', default='cpu')
        self.conf_threshold = float(config('DEFAULT_CONF_THRESHOLD', default='0.3'))
    
    def load_model(self):
        """Load YOLOv11 model on first use"""
        if self.model is not None:
            return
        try:
            from ultralytics import YOLO
            logger.info(f"Loading YOLO model from {self.model_path} on {self.device}")
            self.model = YOLO(self.model_path)
            logger.info("Model loaded successfully")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise
    
    def get_model(self):
        self.load_model()
        return self.model
    
    def get_conf_threshold(self):
        return self.conf_threshold
    
    def set_conf_threshold(self, threshold: float):
        self.conf_threshold = max(0.0, min(1.0, threshold))
