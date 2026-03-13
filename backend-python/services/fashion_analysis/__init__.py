"""
Fashion Analysis Service

A comprehensive PyTorch-based fashion analysis service providing:
- Quick outfit scoring and compatibility analysis
- Color harmony analysis using color theory
- Style classification with CLIP
- Clothing detection with YOLO
- Fit and proportion assessment

Designed for production use with Docker support, caching, and monitoring.
"""

__version__ = "1.0.0"
__author__ = "Fashion Insight App Team"

from .models import OutfitScorer, ClothingDetector, ColorAnalyzer, StyleClassifier
from .utils import ImagePreprocessor, PerformanceMonitor, CacheManager
from .config import settings

__all__ = [
    "OutfitScorer",
    "ClothingDetector", 
    "ColorAnalyzer",
    "StyleClassifier",
    "ImagePreprocessor",
    "PerformanceMonitor",
    "CacheManager",
    "settings"
]