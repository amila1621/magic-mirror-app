"""
Color Analysis Model for Fashion Outfits
"""
import logging
import numpy as np
from typing import List, Dict, Any, Tuple, Optional
import cv2
from PIL import Image
from colorthief import ColorThief
import colorsys
import webcolors
from sklearn.cluster import KMeans
from io import BytesIO

from ..config import settings, COLOR_HARMONY_RULES

logger = logging.getLogger(__name__)

class ColorAnalyzer:
    """Advanced color analysis for fashion compatibility"""
    
    def __init__(self):
        self.primary_colors = settings.PRIMARY_COLORS
        self.harmony_rules = COLOR_HARMONY_RULES
    
    def extract_dominant_colors(self, image: Image.Image, 
                              num_colors: int = 5) -> List[Dict[str, Any]]:
        """
        Extract dominant colors from the image
        
        Args:
            image: PIL Image
            num_colors: Number of dominant colors to extract
            
        Returns:
            List of dominant colors with RGB values and percentages
        """
        try:
            # Convert PIL image to bytes for ColorThief
            img_byte_array = BytesIO()
            image.save(img_byte_array, format='PNG')
            img_byte_array.seek(0)
            
            # Extract color palette
            color_thief = ColorThief(img_byte_array)
            palette = color_thief.get_palette(color_count=num_colors, quality=1)
            
            # Convert to numpy array for clustering
            image_array = np.array(image)
            pixels = image_array.reshape(-1, 3)
            
            # Remove very dark and very light pixels
            pixels = pixels[(pixels.sum(axis=1) > 30) & (pixels.sum(axis=1) < 700)]
            
            if len(pixels) == 0:
                return []
            
            # Perform K-means clustering
            kmeans = KMeans(n_clusters=min(num_colors, len(pixels)), 
                          random_state=42, n_init=10)
            kmeans.fit(pixels)
            
            colors = kmeans.cluster_centers_.astype(int)
            labels = kmeans.labels_
            
            # Calculate color percentages
            unique_labels, counts = np.unique(labels, return_counts=True)
            total_pixels = len(labels)
            
            dominant_colors = []
            for i, (color, count) in enumerate(zip(colors, counts)):
                rgb = tuple(color)
                percentage = (count / total_pixels) * 100
                
                # Get color name
                color_name = self._get_color_name(rgb)
                
                # Get color properties
                hue, saturation, brightness = self._rgb_to_hsv(rgb)
                
                dominant_colors.append({
                    "rgb": rgb,
                    "hex": "#{:02x}{:02x}{:02x}".format(*rgb),
                    "color_name": color_name,
                    "percentage": round(percentage, 2),
                    "hue": round(hue, 2),
                    "saturation": round(saturation, 2),
                    "brightness": round(brightness, 2),
                    "is_neutral": self._is_neutral_color(color_name)
                })
            
            # Sort by percentage
            dominant_colors.sort(key=lambda x: x["percentage"], reverse=True)
            
            return dominant_colors
            
        except Exception as e:
            logger.error(f"Error extracting dominant colors: {e}")
            return []
    
    def analyze_color_harmony(self, colors: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Analyze color harmony based on color theory
        
        Args:
            colors: List of color dictionaries with RGB values
            
        Returns:
            Color harmony analysis results
        """
        if len(colors) < 2:
            return {
                "harmony_score": 0.5,
                "harmony_type": "monochromatic",
                "analysis": "Insufficient colors for harmony analysis"
            }
        
        # Get primary colors (top 3-4 most dominant)
        primary_colors = colors[:4]
        color_names = [c["color_name"] for c in primary_colors]
        
        # Calculate harmony scores for different schemes
        harmony_scores = {}
        
        # Complementary harmony
        harmony_scores["complementary"] = self._calculate_complementary_harmony(color_names)
        
        # Analogous harmony
        harmony_scores["analogous"] = self._calculate_analogous_harmony(primary_colors)
        
        # Triadic harmony
        harmony_scores["triadic"] = self._calculate_triadic_harmony(primary_colors)
        
        # Monochromatic harmony
        harmony_scores["monochromatic"] = self._calculate_monochromatic_harmony(primary_colors)
        
        # Neutral harmony
        harmony_scores["neutral"] = self._calculate_neutral_harmony(color_names)
        
        # Find best harmony type
        best_harmony = max(harmony_scores.items(), key=lambda x: x[1])
        harmony_type, harmony_score = best_harmony
        
        # Generate analysis text
        analysis = self._generate_harmony_analysis(harmony_type, harmony_score, color_names)
        
        return {
            "harmony_score": round(harmony_score, 3),
            "harmony_type": harmony_type,
            "analysis": analysis,
            "color_distribution": self._analyze_color_distribution(colors),
            "temperature": self._analyze_color_temperature(primary_colors),
            "contrast": self._analyze_color_contrast(primary_colors)
        }
    
    def _get_color_name(self, rgb: Tuple[int, int, int]) -> str:
        """Get closest color name for RGB value"""
        try:
            # Try to get exact color name
            return webcolors.rgb_to_name(rgb)
        except ValueError:
            # Find closest color
            min_distance = float('inf')
            closest_color = "unknown"
            
            for color_name in webcolors.CSS3_HEX_TO_NAMES.values():
                try:
                    color_rgb = webcolors.name_to_rgb(color_name)
                    distance = sum((a - b) ** 2 for a, b in zip(rgb, color_rgb))
                    if distance < min_distance:
                        min_distance = distance
                        closest_color = color_name
                except ValueError:
                    continue
            
            return closest_color
    
    def _rgb_to_hsv(self, rgb: Tuple[int, int, int]) -> Tuple[float, float, float]:
        """Convert RGB to HSV"""
        r, g, b = [x / 255.0 for x in rgb]
        return colorsys.rgb_to_hsv(r, g, b)
    
    def _is_neutral_color(self, color_name: str) -> bool:
        """Check if color is neutral"""
        neutral_colors = ["black", "white", "gray", "grey", "beige", "cream", 
                         "brown", "tan", "khaki", "ivory"]
        return any(neutral in color_name.lower() for neutral in neutral_colors)
    
    def _calculate_complementary_harmony(self, color_names: List[str]) -> float:
        """Calculate complementary harmony score"""
        score = 0.0
        pairs_checked = 0
        
        for i, color1 in enumerate(color_names):
            for color2 in color_names[i+1:]:
                pairs_checked += 1
                
                # Check if colors are complementary
                for base_color, complements in self.harmony_rules["complementary"].items():
                    if (base_color in color1.lower() and 
                        any(comp in color2.lower() for comp in complements)):
                        score += 1.0
                    elif (base_color in color2.lower() and 
                          any(comp in color1.lower() for comp in complements)):
                        score += 1.0
        
        return score / max(pairs_checked, 1)
    
    def _calculate_analogous_harmony(self, colors: List[Dict[str, Any]]) -> float:
        """Calculate analogous harmony score based on hue similarity"""
        if len(colors) < 2:
            return 0.0
        
        hues = [c["hue"] for c in colors]
        total_score = 0.0
        pairs = 0
        
        for i, hue1 in enumerate(hues):
            for hue2 in hues[i+1:]:
                pairs += 1
                hue_diff = min(abs(hue1 - hue2), 360 - abs(hue1 - hue2))
                
                # Analogous colors are within 30-60 degrees
                if 10 <= hue_diff <= 60:
                    total_score += 1.0
                elif hue_diff <= 90:
                    total_score += 0.5
        
        return total_score / max(pairs, 1)
    
    def _calculate_triadic_harmony(self, colors: List[Dict[str, Any]]) -> float:
        """Calculate triadic harmony score"""
        if len(colors) < 3:
            return 0.0
        
        hues = [c["hue"] for c in colors[:3]]
        
        # Check if hues are approximately 120 degrees apart
        hues_sorted = sorted(hues)
        if len(hues_sorted) >= 3:
            diff1 = abs(hues_sorted[1] - hues_sorted[0])
            diff2 = abs(hues_sorted[2] - hues_sorted[1])
            diff3 = abs(hues_sorted[0] + 360 - hues_sorted[2])
            
            ideal_diff = 120
            score1 = 1.0 - abs(diff1 - ideal_diff) / ideal_diff
            score2 = 1.0 - abs(diff2 - ideal_diff) / ideal_diff
            score3 = 1.0 - abs(diff3 - ideal_diff) / ideal_diff
            
            return max(0, (score1 + score2 + score3) / 3)
        
        return 0.0
    
    def _calculate_monochromatic_harmony(self, colors: List[Dict[str, Any]]) -> float:
        """Calculate monochromatic harmony score"""
        if len(colors) < 2:
            return 0.0
        
        # Check if colors have similar hues but different saturations/brightness
        base_hue = colors[0]["hue"]
        score = 0.0
        
        for color in colors[1:]:
            hue_diff = min(abs(color["hue"] - base_hue), 360 - abs(color["hue"] - base_hue))
            if hue_diff <= 30:  # Similar hue
                score += 1.0
            elif hue_diff <= 60:
                score += 0.5
        
        return score / (len(colors) - 1)
    
    def _calculate_neutral_harmony(self, color_names: List[str]) -> float:
        """Calculate neutral color harmony score"""
        neutral_count = sum(1 for name in color_names if self._is_neutral_color(name))
        total_colors = len(color_names)
        
        if total_colors == 0:
            return 0.0
        
        # High score if mostly neutrals, medium if balanced
        neutral_ratio = neutral_count / total_colors
        
        if neutral_ratio >= 0.7:
            return 0.9  # High neutral harmony
        elif neutral_ratio >= 0.4:
            return 0.7  # Good balance
        else:
            return neutral_ratio * 0.5  # Some neutral presence
    
    def _analyze_color_distribution(self, colors: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Analyze the distribution of colors"""
        total_percentage = sum(c["percentage"] for c in colors)
        
        # Check if one color dominates
        dominant_color = colors[0] if colors else None
        is_balanced = dominant_color["percentage"] < 60 if dominant_color else False
        
        return {
            "is_balanced": is_balanced,
            "dominant_color": dominant_color["color_name"] if dominant_color else None,
            "dominant_percentage": dominant_color["percentage"] if dominant_color else 0,
            "color_count": len(colors),
            "total_analyzed": round(total_percentage, 2)
        }
    
    def _analyze_color_temperature(self, colors: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Analyze color temperature (warm vs cool)"""
        warm_count = 0
        cool_count = 0
        neutral_count = 0
        
        for color in colors:
            hue = color["hue"]
            
            # Warm colors: red, orange, yellow (0-60, 300-360)
            if (0 <= hue <= 60) or (300 <= hue <= 360):
                warm_count += color["percentage"]
            # Cool colors: blue, green, purple (120-300)
            elif 120 <= hue <= 300:
                cool_count += color["percentage"]
            else:
                neutral_count += color["percentage"]
        
        total = warm_count + cool_count + neutral_count
        
        if total == 0:
            return {"temperature": "neutral", "balance": 0.5}
        
        warm_ratio = warm_count / total
        cool_ratio = cool_count / total
        
        if warm_ratio > cool_ratio + 0.2:
            temperature = "warm"
        elif cool_ratio > warm_ratio + 0.2:
            temperature = "cool"
        else:
            temperature = "balanced"
        
        return {
            "temperature": temperature,
            "warm_percentage": round(warm_ratio * 100, 2),
            "cool_percentage": round(cool_ratio * 100, 2),
            "neutral_percentage": round((neutral_count / total) * 100, 2),
            "balance": round(0.5 + (warm_ratio - cool_ratio) * 0.5, 3)
        }
    
    def _analyze_color_contrast(self, colors: List[Dict[str, Any]]) -> Dict[str, float]:
        """Analyze color contrast levels"""
        if len(colors) < 2:
            return {"contrast_score": 0.5}
        
        contrasts = []
        
        for i, color1 in enumerate(colors):
            for color2 in colors[i+1:]:
                # Calculate luminance difference
                brightness_diff = abs(color1["brightness"] - color2["brightness"])
                saturation_diff = abs(color1["saturation"] - color2["saturation"])
                
                contrast = (brightness_diff + saturation_diff) / 2
                contrasts.append(contrast)
        
        avg_contrast = sum(contrasts) / len(contrasts)
        
        return {
            "contrast_score": round(min(avg_contrast, 1.0), 3),
            "max_contrast": round(max(contrasts), 3),
            "min_contrast": round(min(contrasts), 3)
        }
    
    def _generate_harmony_analysis(self, harmony_type: str, score: float, 
                                 colors: List[str]) -> str:
        """Generate human-readable harmony analysis"""
        color_list = ", ".join(colors[:3])
        
        if score >= 0.8:
            quality = "excellent"
        elif score >= 0.6:
            quality = "good"
        elif score >= 0.4:
            quality = "moderate"
        else:
            quality = "poor"
        
        analysis_templates = {
            "complementary": f"Colors show {quality} complementary harmony with {color_list}",
            "analogous": f"Colors display {quality} analogous harmony with similar hues",
            "triadic": f"Colors form {quality} triadic harmony with balanced spacing",
            "monochromatic": f"Colors create {quality} monochromatic scheme with unified tones",
            "neutral": f"Colors achieve {quality} neutral harmony with balanced tones"
        }
        
        return analysis_templates.get(harmony_type, 
                                    f"Colors show {quality} overall harmony")
    
    def analyze_outfit_colors(self, image: Image.Image, 
                            clothing_regions: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """
        Complete color analysis for an outfit
        
        Args:
            image: Full outfit image
            clothing_regions: Optional list of detected clothing regions
            
        Returns:
            Comprehensive color analysis
        """
        try:
            # Extract dominant colors from full image
            overall_colors = self.extract_dominant_colors(image)
            
            # Analyze individual regions if provided
            region_analyses = []
            if clothing_regions:
                for region in clothing_regions:
                    if "cropped_image" in region:
                        region_colors = self.extract_dominant_colors(region["cropped_image"], num_colors=3)
                        region_analyses.append({
                            "category": region.get("category", "unknown"),
                            "colors": region_colors,
                            "dominant_color": region_colors[0]["color_name"] if region_colors else "unknown"
                        })
            
            # Overall harmony analysis
            harmony_analysis = self.analyze_color_harmony(overall_colors)
            
            return {
                "overall_colors": overall_colors,
                "region_analyses": region_analyses,
                "harmony_analysis": harmony_analysis,
                "color_count": len(overall_colors),
                "processing_success": True
            }
            
        except Exception as e:
            logger.error(f"Error in outfit color analysis: {e}")
            return {
                "overall_colors": [],
                "region_analyses": [],
                "harmony_analysis": {"harmony_score": 0.5, "analysis": "Analysis failed"},
                "color_count": 0,
                "processing_success": False,
                "error": str(e)
            }