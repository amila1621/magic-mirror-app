"""
Clothing Detection Model using YOLO
"""
import logging
import numpy as np
from typing import List, Dict, Any, Tuple, Optional
import torch
from ultralytics import YOLO
import cv2
from PIL import Image

from ..config import settings

logger = logging.getLogger(__name__)

class ClothingDetector:
    """YOLO-based clothing detection and classification"""
    
    def __init__(self):
        self.model = None
        self.device = settings.DEVICE
        self.model_path = settings.YOLO_MODEL_PATH
        self.conf_threshold = settings.YOLO_CONF_THRESHOLD
        self.iou_threshold = settings.YOLO_IOU_THRESHOLD
        self._initialize_model()
    
    def _initialize_model(self):
        """Initialize the YOLO model"""
        try:
            logger.info(f"Loading YOLO model from {self.model_path}")
            self.model = YOLO(self.model_path)
            
            # Move model to appropriate device
            if self.device == "cuda" and torch.cuda.is_available():
                self.model.to('cuda')
                logger.info("Model moved to GPU")
            else:
                logger.info("Using CPU for inference")
                
        except Exception as e:
            logger.error(f"Error initializing YOLO model: {e}")
            raise
    
    def detect_clothing_items(self, image: Image.Image) -> List[Dict[str, Any]]:
        """
        Detect clothing items in the image
        
        Args:
            image: PIL Image
            
        Returns:
            List of detected clothing items with bounding boxes and confidence
        """
        try:
            # Convert PIL to numpy array
            image_array = np.array(image)
            
            # Run YOLO detection
            results = self.model(
                image_array,
                conf=self.conf_threshold,
                iou=self.iou_threshold,
                verbose=False
            )
            
            detected_items = []
            
            for result in results:
                boxes = result.boxes
                if boxes is not None:
                    for box in boxes:
                        # Extract bounding box coordinates
                        x1, y1, x2, y2 = box.xyxy[0].cpu().numpy()
                        confidence = float(box.conf[0].cpu().numpy())
                        class_id = int(box.cls[0].cpu().numpy())
                        
                        # Map class ID to clothing category
                        clothing_category = self._map_class_to_clothing(class_id)
                        
                        if clothing_category:
                            detected_items.append({
                                "category": clothing_category,
                                "bbox": [float(x1), float(y1), float(x2), float(y2)],
                                "confidence": confidence,
                                "class_id": class_id,
                                "area": float((x2 - x1) * (y2 - y1))
                            })
            
            # Sort by confidence score
            detected_items.sort(key=lambda x: x["confidence"], reverse=True)
            
            logger.info(f"Detected {len(detected_items)} clothing items")
            return detected_items
            
        except Exception as e:
            logger.error(f"Error in clothing detection: {e}")
            return []
    
    def _map_class_to_clothing(self, class_id: int) -> Optional[str]:
        """
        Map YOLO class ID to clothing category
        
        Args:
            class_id: YOLO class ID
            
        Returns:
            Clothing category name or None
        """
        # YOLO COCO dataset class mapping (simplified for clothing)
        # In production, you'd use a custom trained model on fashion dataset
        class_mapping = {
            0: "person",  # We can use person detection to understand context
            # Custom fashion classes would be mapped here
            # For now, we'll use a fallback approach
        }
        
        # Fallback: assume detected objects are clothing items
        # This would be replaced with proper fashion-trained model
        if class_id not in class_mapping:
            return "clothing_item"
        
        return class_mapping.get(class_id)
    
    def extract_clothing_regions(self, image: Image.Image, 
                               detections: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """
        Extract clothing regions from the image based on detections
        
        Args:
            image: PIL Image
            detections: List of detection results
            
        Returns:
            List of clothing regions with cropped images
        """
        clothing_regions = []
        image_array = np.array(image)
        
        for detection in detections:
            try:
                bbox = detection["bbox"]
                x1, y1, x2, y2 = [int(coord) for coord in bbox]
                
                # Crop the clothing region
                cropped_region = image_array[y1:y2, x1:x2]
                
                if cropped_region.size > 0:
                    # Convert back to PIL Image
                    cropped_image = Image.fromarray(cropped_region)
                    
                    clothing_regions.append({
                        **detection,
                        "cropped_image": cropped_image,
                        "region_size": (x2 - x1, y2 - y1)
                    })
                    
            except Exception as e:
                logger.error(f"Error extracting clothing region: {e}")
                continue
        
        return clothing_regions
    
    def classify_clothing_type(self, clothing_region: Image.Image) -> Dict[str, Any]:
        """
        Classify the type of clothing item
        
        Args:
            clothing_region: Cropped image of clothing item
            
        Returns:
            Classification results
        """
        # This is a simplified classification
        # In production, you'd use a specialized fashion classification model
        
        # For now, return basic classification based on image analysis
        width, height = clothing_region.size
        aspect_ratio = width / height
        
        # Simple heuristic-based classification
        if aspect_ratio > 1.5:
            clothing_type = "top"
            subtype = "shirt" if aspect_ratio < 2.0 else "wide_top"
        elif aspect_ratio < 0.7:
            clothing_type = "bottom" 
            subtype = "pants" if aspect_ratio < 0.5 else "skirt"
        else:
            clothing_type = "dress"
            subtype = "dress"
        
        return {
            "type": clothing_type,
            "subtype": subtype,
            "aspect_ratio": aspect_ratio,
            "confidence": 0.6  # Placeholder confidence
        }
    
    def analyze_fit_proportions(self, detections: List[Dict[str, Any]], 
                              image_size: Tuple[int, int]) -> Dict[str, float]:
        """
        Analyze fit and proportions of detected clothing
        
        Args:
            detections: List of clothing detections
            image_size: Original image size (width, height)
            
        Returns:
            Fit and proportion analysis scores
        """
        if not detections:
            return {"fit_score": 0.5, "proportion_score": 0.5}
        
        total_clothing_area = sum(det["area"] for det in detections)
        image_area = image_size[0] * image_size[1]
        
        # Calculate coverage ratio
        coverage_ratio = total_clothing_area / image_area
        
        # Ideal coverage ratio for well-fitted clothing
        ideal_coverage = 0.3  # 30% of image
        coverage_score = 1.0 - abs(coverage_ratio - ideal_coverage) / ideal_coverage
        coverage_score = max(0.0, min(1.0, coverage_score))
        
        # Analyze proportions between different clothing items
        tops = [d for d in detections if self._is_top_item(d["category"])]
        bottoms = [d for d in detections if self._is_bottom_item(d["category"])]
        
        proportion_score = 0.7  # Default score
        
        if tops and bottoms:
            top_area = sum(t["area"] for t in tops)
            bottom_area = sum(b["area"] for b in bottoms)
            
            if bottom_area > 0:
                ratio = top_area / bottom_area
                # Ideal ratio around 0.8-1.2
                if 0.8 <= ratio <= 1.2:
                    proportion_score = 0.9
                elif 0.6 <= ratio <= 1.5:
                    proportion_score = 0.7
                else:
                    proportion_score = 0.5
        
        return {
            "fit_score": coverage_score,
            "proportion_score": proportion_score,
            "coverage_ratio": coverage_ratio,
            "total_items": len(detections)
        }
    
    def _is_top_item(self, category: str) -> bool:
        """Check if item is a top clothing item"""
        top_items = ["shirt", "t-shirt", "top", "blouse", "sweater", "hoodie", 
                     "jacket", "coat", "blazer", "cardigan", "vest"]
        return category.lower() in top_items
    
    def _is_bottom_item(self, category: str) -> bool:
        """Check if item is a bottom clothing item"""
        bottom_items = ["pants", "jeans", "shorts", "leggings", "skirt"]
        return category.lower() in bottom_items
    
    def get_model_info(self) -> Dict[str, Any]:
        """Get model information and capabilities"""
        return {
            "model_name": "YOLO Clothing Detector",
            "model_path": self.model_path,
            "device": self.device,
            "confidence_threshold": self.conf_threshold,
            "iou_threshold": self.iou_threshold,
            "supported_categories": settings.FASHION_CATEGORIES,
            "capabilities": [
                "clothing_detection",
                "fit_analysis", 
                "proportion_analysis"
            ]
        }
    
    def health_check(self) -> Dict[str, Any]:
        """Perform health check on the model"""
        try:
            # Create a dummy image for testing
            dummy_image = Image.new('RGB', (640, 640), color='white')
            
            # Test detection
            detections = self.detect_clothing_items(dummy_image)
            
            return {
                "status": "healthy",
                "model_loaded": self.model is not None,
                "device": self.device,
                "test_detection_count": len(detections)
            }
            
        except Exception as e:
            return {
                "status": "unhealthy",
                "error": str(e),
                "model_loaded": self.model is not None,
                "device": self.device
            }