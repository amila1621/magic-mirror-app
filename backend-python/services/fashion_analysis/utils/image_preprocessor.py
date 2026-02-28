"""
Image preprocessing utilities for fashion analysis
"""
import logging
import numpy as np
from typing import Tuple, Optional, Union
import cv2
from PIL import Image, ImageEnhance, ImageFilter
import io
import base64

from ..config import settings

logger = logging.getLogger(__name__)

class ImagePreprocessor:
    """Image preprocessing for fashion analysis models"""
    
    def __init__(self):
        self.max_size = settings.MAX_IMAGE_SIZE
        self.allowed_formats = settings.ALLOWED_IMAGE_FORMATS
    
    def preprocess_image(self, image: Union[Image.Image, bytes, str]) -> Image.Image:
        """
        Preprocess image for fashion analysis
        
        Args:
            image: PIL Image, bytes, or base64 string
            
        Returns:
            Preprocessed PIL Image
        """
        try:
            # Convert input to PIL Image
            pil_image = self._convert_to_pil(image)
            
            # Validate image format
            if not self._validate_image_format(pil_image):
                raise ValueError("Unsupported image format")
            
            # Resize image if needed
            pil_image = self._resize_image(pil_image)
            
            # Enhance image quality
            pil_image = self._enhance_image(pil_image)
            
            # Normalize image
            pil_image = self._normalize_image(pil_image)
            
            return pil_image
            
        except Exception as e:
            logger.error(f"Error preprocessing image: {e}")
            raise
    
    def _convert_to_pil(self, image: Union[Image.Image, bytes, str]) -> Image.Image:
        """Convert various image formats to PIL Image"""
        if isinstance(image, Image.Image):
            return image
        elif isinstance(image, bytes):
            return Image.open(io.BytesIO(image))
        elif isinstance(image, str):
            # Assume base64 encoded image
            try:
                image_data = base64.b64decode(image)
                return Image.open(io.BytesIO(image_data))
            except Exception:
                raise ValueError("Invalid base64 image data")
        else:
            raise ValueError("Unsupported image type")
    
    def _validate_image_format(self, image: Image.Image) -> bool:
        """Validate image format and properties"""
        if image.format and image.format.lower() not in self.allowed_formats:
            return False
        
        # Check image dimensions
        width, height = image.size
        if width < 32 or height < 32:
            return False
        
        if width > 4096 or height > 4096:
            return False
        
        return True
    
    def _resize_image(self, image: Image.Image) -> Image.Image:
        """Resize image while maintaining aspect ratio"""
        width, height = image.size
        
        # Calculate new size maintaining aspect ratio
        if max(width, height) > self.max_size:
            if width > height:
                new_width = self.max_size
                new_height = int((height * self.max_size) / width)
            else:
                new_height = self.max_size
                new_width = int((width * self.max_size) / height)
            
            image = image.resize((new_width, new_height), Image.Resampling.LANCZOS)
            logger.debug(f"Resized image from {width}x{height} to {new_width}x{new_height}")
        
        return image
    
    def _enhance_image(self, image: Image.Image) -> Image.Image:
        """Enhance image quality for better analysis"""
        try:
            # Convert to RGB if not already
            if image.mode != 'RGB':
                image = image.convert('RGB')
            
            # Slight sharpening
            enhancer = ImageEnhance.Sharpness(image)
            image = enhancer.enhance(1.1)
            
            # Slight contrast enhancement
            enhancer = ImageEnhance.Contrast(image)
            image = enhancer.enhance(1.05)
            
            return image
            
        except Exception as e:
            logger.warning(f"Image enhancement failed: {e}")
            return image
    
    def _normalize_image(self, image: Image.Image) -> Image.Image:
        """Normalize image for consistent processing"""
        # Ensure RGB mode
        if image.mode != 'RGB':
            image = image.convert('RGB')
        
        return image
    
    def create_thumbnail(self, image: Image.Image, size: Tuple[int, int] = (224, 224)) -> Image.Image:
        """Create thumbnail for quick analysis"""
        thumbnail = image.copy()
        thumbnail.thumbnail(size, Image.Resampling.LANCZOS)
        return thumbnail
    
    def extract_clothing_region(self, image: Image.Image, bbox: Tuple[int, int, int, int], 
                              padding: int = 10) -> Image.Image:
        """
        Extract clothing region with padding
        
        Args:
            image: Source image
            bbox: Bounding box (x1, y1, x2, y2)
            padding: Padding around bounding box
            
        Returns:
            Cropped image region
        """
        x1, y1, x2, y2 = bbox
        width, height = image.size
        
        # Add padding
        x1 = max(0, x1 - padding)
        y1 = max(0, y1 - padding)
        x2 = min(width, x2 + padding)
        y2 = min(height, y2 + padding)
        
        return image.crop((x1, y1, x2, y2))
    
    def apply_color_correction(self, image: Image.Image) -> Image.Image:
        """Apply basic color correction for better analysis"""
        try:
            # Convert to numpy array
            img_array = np.array(image)
            
            # Apply histogram equalization on L channel in LAB color space
            lab = cv2.cvtColor(img_array, cv2.COLOR_RGB2LAB)
            l, a, b = cv2.split(lab)
            
            # Apply CLAHE to L channel
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
            l = clahe.apply(l)
            
            # Merge channels and convert back
            lab = cv2.merge([l, a, b])
            corrected = cv2.cvtColor(lab, cv2.COLOR_LAB2RGB)
            
            return Image.fromarray(corrected)
            
        except Exception as e:
            logger.warning(f"Color correction failed: {e}")
            return image
    
    def detect_background(self, image: Image.Image) -> Optional[Tuple[int, int, int]]:
        """
        Detect dominant background color
        
        Returns:
            RGB tuple of background color or None
        """
        try:
            # Convert to numpy array
            img_array = np.array(image)
            height, width = img_array.shape[:2]
            
            # Sample edge pixels (likely background)
            edge_pixels = []
            
            # Top and bottom edges
            edge_pixels.extend(img_array[0, :].reshape(-1, 3))
            edge_pixels.extend(img_array[-1, :].reshape(-1, 3))
            
            # Left and right edges
            edge_pixels.extend(img_array[:, 0].reshape(-1, 3))
            edge_pixels.extend(img_array[:, -1].reshape(-1, 3))
            
            edge_pixels = np.array(edge_pixels)
            
            # Find most common color
            from sklearn.cluster import KMeans
            kmeans = KMeans(n_clusters=3, random_state=42, n_init=10)
            kmeans.fit(edge_pixels)
            
            # Return the cluster center with most points
            labels = kmeans.labels_
            unique_labels, counts = np.unique(labels, return_counts=True)
            dominant_label = unique_labels[np.argmax(counts)]
            
            background_color = kmeans.cluster_centers_[dominant_label]
            return tuple(map(int, background_color))
            
        except Exception as e:
            logger.warning(f"Background detection failed: {e}")
            return None
    
    def remove_background_artifacts(self, image: Image.Image) -> Image.Image:
        """Remove common background artifacts and noise"""
        try:
            # Apply median filter to reduce noise
            img_array = np.array(image)
            denoised = cv2.medianBlur(img_array, 3)
            
            return Image.fromarray(denoised)
            
        except Exception as e:
            logger.warning(f"Background artifact removal failed: {e}")
            return image
    
    def validate_image_quality(self, image: Image.Image) -> Dict[str, Any]:
        """
        Validate image quality for fashion analysis
        
        Returns:
            Quality assessment results
        """
        width, height = image.size
        img_array = np.array(image)
        
        # Calculate basic quality metrics
        quality_metrics = {
            "resolution": {"width": width, "height": height},
            "aspect_ratio": width / height,
            "total_pixels": width * height,
            "is_suitable": True,
            "warnings": []
        }
        
        # Check resolution
        if width < 224 or height < 224:
            quality_metrics["warnings"].append("Low resolution may affect analysis accuracy")
            
        # Check aspect ratio
        aspect_ratio = width / height
        if aspect_ratio < 0.5 or aspect_ratio > 2.0:
            quality_metrics["warnings"].append("Unusual aspect ratio detected")
        
        # Check for very dark or very bright images
        brightness = np.mean(img_array)
        if brightness < 50:
            quality_metrics["warnings"].append("Image is very dark")
        elif brightness > 200:
            quality_metrics["warnings"].append("Image is very bright")
        
        # Check for low contrast
        std_dev = np.std(img_array)
        if std_dev < 30:
            quality_metrics["warnings"].append("Low contrast detected")
        
        quality_metrics["brightness"] = float(brightness)
        quality_metrics["contrast"] = float(std_dev)
        quality_metrics["is_suitable"] = len(quality_metrics["warnings"]) == 0
        
        return quality_metrics
    
    def batch_preprocess(self, images: List[Union[Image.Image, bytes, str]]) -> List[Image.Image]:
        """
        Preprocess multiple images in batch
        
        Args:
            images: List of images in various formats
            
        Returns:
            List of preprocessed PIL Images
        """
        processed_images = []
        
        for i, image in enumerate(images):
            try:
                processed = self.preprocess_image(image)
                processed_images.append(processed)
            except Exception as e:
                logger.error(f"Failed to preprocess image {i}: {e}")
                # Create a placeholder image for failed processing
                placeholder = Image.new('RGB', (self.max_size, self.max_size), color='gray')
                processed_images.append(placeholder)
        
        return processed_images
    
    def image_to_base64(self, image: Image.Image, format: str = 'JPEG') -> str:
        """Convert PIL Image to base64 string"""
        buffer = io.BytesIO()
        image.save(buffer, format=format)
        img_str = base64.b64encode(buffer.getvalue()).decode()
        return img_str
    
    def get_image_stats(self, image: Image.Image) -> Dict[str, Any]:
        """Get detailed image statistics"""
        img_array = np.array(image)
        
        return {
            "size": image.size,
            "mode": image.mode,
            "format": getattr(image, 'format', None),
            "mean_rgb": np.mean(img_array, axis=(0, 1)).tolist(),
            "std_rgb": np.std(img_array, axis=(0, 1)).tolist(),
            "brightness": float(np.mean(img_array)),
            "contrast": float(np.std(img_array)),
            "file_size_estimate": len(self.image_to_base64(image))
        }