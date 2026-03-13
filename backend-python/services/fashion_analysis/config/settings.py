"""
Fashion Analysis Service Configuration
"""
import os
from typing import List, Dict, Any
from pydantic import BaseSettings, validator
from pathlib import Path

class Settings(BaseSettings):
    """Configuration settings for Fashion Analysis Service"""
    
    # Service Settings
    APP_NAME: str = "Fashion Analysis Service"
    APP_VERSION: str = "1.0.0"
    HOST: str = "0.0.0.0"
    PORT: int = 8001
    DEBUG: bool = False
    
    # Model Settings
    DEVICE: str = "cuda" if os.system("nvidia-smi") == 0 else "cpu"
    MODEL_CACHE_DIR: str = "./models/cache"
    MAX_IMAGE_SIZE: int = 640
    BATCH_SIZE: int = 16
    
    # YOLO Model Configuration
    YOLO_MODEL_PATH: str = "yolov8n.pt"  # Will download automatically
    YOLO_CONF_THRESHOLD: float = 0.5
    YOLO_IOU_THRESHOLD: float = 0.45
    
    # CLIP Model Configuration
    CLIP_MODEL_NAME: str = "ViT-B/32"
    CLIP_PRETRAINED: str = "openai"
    
    # Fashion Categories
    FASHION_CATEGORIES: List[str] = [
        "shirt", "t-shirt", "top", "blouse", "sweater", "hoodie",
        "dress", "skirt", "pants", "jeans", "shorts", "leggings",
        "jacket", "coat", "blazer", "cardigan", "vest",
        "shoes", "sneakers", "boots", "sandals", "heels",
        "hat", "cap", "scarf", "belt", "bag", "accessories"
    ]
    
    # Color Analysis
    PRIMARY_COLORS: List[str] = [
        "red", "blue", "green", "yellow", "orange", "purple",
        "pink", "brown", "black", "white", "gray", "beige"
    ]
    
    # Style Categories
    STYLE_CATEGORIES: List[str] = [
        "casual", "formal", "business", "sporty", "bohemian",
        "vintage", "modern", "classic", "trendy", "minimalist",
        "edgy", "romantic", "preppy", "gothic", "streetwear"
    ]
    
    # Performance Settings
    MAX_WORKERS: int = 4
    TIMEOUT_SECONDS: int = 30
    CACHE_TTL_SECONDS: int = 3600  # 1 hour
    MAX_CONCURRENT_REQUESTS: int = 50
    
    # Scoring Thresholds
    COLOR_HARMONY_THRESHOLD: float = 0.6
    STYLE_COHESION_THRESHOLD: float = 0.7
    FIT_PROPORTION_THRESHOLD: float = 0.65
    OVERALL_SCORE_WEIGHTS: Dict[str, float] = {
        "color_harmony": 0.3,
        "style_cohesion": 0.4,
        "fit_proportion": 0.3
    }
    
    # API Settings
    MAX_REQUEST_SIZE: int = 10 * 1024 * 1024  # 10MB
    ALLOWED_IMAGE_FORMATS: List[str] = ["jpg", "jpeg", "png", "bmp"]
    
    # Logging
    LOG_LEVEL: str = "INFO"
    LOG_FORMAT: str = "%(asctime)s - %(name)s - %(levelname)s - %(message)s"
    
    # Health Check
    HEALTH_CHECK_INTERVAL: int = 60  # seconds
    
    @validator("DEVICE")
    def validate_device(cls, v):
        """Validate device setting"""
        import torch
        if v == "cuda" and not torch.cuda.is_available():
            return "cpu"
        return v
    
    @validator("MODEL_CACHE_DIR")
    def create_model_cache_dir(cls, v):
        """Ensure model cache directory exists"""
        Path(v).mkdir(parents=True, exist_ok=True)
        return v
    
    class Config:
        env_file = ".env"
        case_sensitive = True

# Global settings instance
settings = Settings()

# Color harmony rules based on color theory
COLOR_HARMONY_RULES = {
    "complementary": {
        "red": ["green"],
        "blue": ["orange"], 
        "yellow": ["purple"],
        "green": ["red"],
        "orange": ["blue"],
        "purple": ["yellow"]
    },
    "analogous": {
        "red": ["orange", "purple"],
        "orange": ["red", "yellow"],
        "yellow": ["orange", "green"],
        "green": ["yellow", "blue"],
        "blue": ["green", "purple"],
        "purple": ["blue", "red"]
    },
    "triadic": {
        "red": ["blue", "yellow"],
        "blue": ["red", "yellow"],
        "yellow": ["red", "blue"],
        "green": ["orange", "purple"],
        "orange": ["green", "purple"],
        "purple": ["green", "orange"]
    },
    "neutral_combinations": {
        "black": ["white", "gray", "beige"],
        "white": ["black", "gray", "beige"],
        "gray": ["black", "white", "beige"],
        "beige": ["black", "white", "gray", "brown"],
        "brown": ["beige", "white", "cream"]
    }
}

# Style compatibility matrix
STYLE_COMPATIBILITY = {
    "formal": ["business", "classic", "minimalist"],
    "business": ["formal", "classic", "minimalist", "preppy"],
    "casual": ["sporty", "modern", "streetwear", "minimalist"],
    "sporty": ["casual", "modern", "streetwear"],
    "bohemian": ["vintage", "romantic"],
    "vintage": ["bohemian", "romantic", "classic"],
    "modern": ["minimalist", "casual", "sporty"],
    "classic": ["formal", "business", "vintage", "preppy"],
    "trendy": ["modern", "streetwear", "edgy"],
    "minimalist": ["modern", "formal", "business", "casual"],
    "edgy": ["trendy", "gothic", "streetwear"],
    "romantic": ["bohemian", "vintage"],
    "preppy": ["classic", "business"],
    "gothic": ["edgy"],
    "streetwear": ["casual", "sporty", "trendy", "edgy"]
}