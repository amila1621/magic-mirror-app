"""
Style Classification Model using CLIP
"""
import logging
import numpy as np
from typing import List, Dict, Any, Tuple, Optional
import torch
from PIL import Image
import clip
from sklearn.metrics.pairwise import cosine_similarity

from ..config import settings, STYLE_COMPATIBILITY

logger = logging.getLogger(__name__)

class StyleClassifier:
    """CLIP-based style classification and compatibility analysis"""
    
    def __init__(self):
        self.device = settings.DEVICE
        self.model = None
        self.preprocess = None
        self.style_categories = settings.STYLE_CATEGORIES
        self.style_compatibility = STYLE_COMPATIBILITY
        self._initialize_model()
    
    def _initialize_model(self):
        """Initialize the CLIP model"""
        try:
            logger.info("Loading CLIP model for style classification")
            
            # Load CLIP model
            self.model, self.preprocess = clip.load(
                settings.CLIP_MODEL_NAME, 
                device=self.device
            )
            
            logger.info(f"CLIP model loaded successfully on {self.device}")
            
        except Exception as e:
            logger.error(f"Error initializing CLIP model: {e}")
            raise
    
    def classify_style(self, image: Image.Image) -> Dict[str, Any]:
        """
        Classify the overall style of an outfit
        
        Args:
            image: PIL Image of the outfit
            
        Returns:
            Style classification results with confidence scores
        """
        try:
            # Preprocess image
            image_tensor = self.preprocess(image).unsqueeze(0).to(self.device)
            
            # Create text prompts for each style category
            text_prompts = [f"a {style} fashion outfit" for style in self.style_categories]
            text_tokens = clip.tokenize(text_prompts).to(self.device)
            
            with torch.no_grad():
                # Get image and text features
                image_features = self.model.encode_image(image_tensor)
                text_features = self.model.encode_text(text_tokens)
                
                # Calculate similarities
                similarities = torch.cosine_similarity(
                    image_features, text_features, dim=-1
                )
                
                # Convert to probabilities
                probabilities = torch.softmax(similarities, dim=0)
            
            # Create results
            style_scores = {}
            for style, prob in zip(self.style_categories, probabilities):
                style_scores[style] = float(prob)
            
            # Sort by confidence
            sorted_styles = sorted(style_scores.items(), key=lambda x: x[1], reverse=True)
            
            # Get top predictions
            top_style = sorted_styles[0][0]
            top_confidence = sorted_styles[0][1]
            
            # Additional style descriptors
            style_descriptors = self._analyze_style_descriptors(image)
            
            return {
                "primary_style": top_style,
                "confidence": round(top_confidence, 3),
                "all_scores": {k: round(v, 3) for k, v in style_scores.items()},
                "top_3_styles": [(style, round(conf, 3)) for style, conf in sorted_styles[:3]],
                "style_descriptors": style_descriptors,
                "classification_success": True
            }
            
        except Exception as e:
            logger.error(f"Error in style classification: {e}")
            return {
                "primary_style": "casual",
                "confidence": 0.5,
                "all_scores": {},
                "top_3_styles": [],
                "style_descriptors": {},
                "classification_success": False,
                "error": str(e)
            }
    
    def _analyze_style_descriptors(self, image: Image.Image) -> Dict[str, float]:
        """
        Analyze specific style descriptors using CLIP
        
        Args:
            image: PIL Image
            
        Returns:
            Dictionary of style descriptor scores
        """
        descriptors = [
            "elegant", "casual", "sporty", "formal", "trendy", "classic",
            "bohemian", "minimalist", "edgy", "romantic", "professional",
            "relaxed", "sophisticated", "youthful", "mature", "colorful",
            "monochrome", "patterned", "plain", "fitted", "loose"
        ]
        
        try:
            image_tensor = self.preprocess(image).unsqueeze(0).to(self.device)
            text_prompts = [f"a {descriptor} outfit" for descriptor in descriptors]
            text_tokens = clip.tokenize(text_prompts).to(self.device)
            
            with torch.no_grad():
                image_features = self.model.encode_image(image_tensor)
                text_features = self.model.encode_text(text_tokens)
                
                similarities = torch.cosine_similarity(
                    image_features, text_features, dim=-1
                )
            
            descriptor_scores = {}
            for descriptor, score in zip(descriptors, similarities):
                descriptor_scores[descriptor] = float(torch.sigmoid(score))
            
            return descriptor_scores
            
        except Exception as e:
            logger.error(f"Error analyzing style descriptors: {e}")
            return {}
    
    def analyze_style_cohesion(self, image: Image.Image, 
                             clothing_regions: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """
        Analyze how well different pieces work together stylistically
        
        Args:
            image: Full outfit image
            clothing_regions: Optional list of detected clothing regions
            
        Returns:
            Style cohesion analysis
        """
        try:
            # Classify overall style
            overall_style = self.classify_style(image)
            
            # Analyze individual pieces if regions provided
            piece_styles = []
            if clothing_regions:
                for region in clothing_regions[:5]:  # Limit to 5 pieces for performance
                    if "cropped_image" in region:
                        piece_style = self.classify_style(region["cropped_image"])
                        piece_styles.append({
                            "category": region.get("category", "unknown"),
                            "style": piece_style["primary_style"],
                            "confidence": piece_style["confidence"]
                        })
            
            # Calculate cohesion score
            cohesion_score = self._calculate_style_cohesion_score(
                overall_style["primary_style"], 
                piece_styles
            )
            
            # Analyze style compatibility
            compatibility = self._analyze_style_compatibility(piece_styles)
            
            return {
                "cohesion_score": cohesion_score,
                "overall_style": overall_style["primary_style"],
                "overall_confidence": overall_style["confidence"],
                "piece_styles": piece_styles,
                "compatibility_analysis": compatibility,
                "analysis": self._generate_cohesion_analysis(cohesion_score, overall_style["primary_style"])
            }
            
        except Exception as e:
            logger.error(f"Error in style cohesion analysis: {e}")
            return {
                "cohesion_score": 0.5,
                "overall_style": "casual",
                "overall_confidence": 0.5,
                "piece_styles": [],
                "compatibility_analysis": {},
                "analysis": "Style analysis failed",
                "error": str(e)
            }
    
    def _calculate_style_cohesion_score(self, overall_style: str, 
                                      piece_styles: List[Dict[str, Any]]) -> float:
        """Calculate how well individual pieces match the overall style"""
        if not piece_styles:
            return 0.7  # Default score when no pieces detected
        
        matching_pieces = 0
        total_confidence = 0
        
        for piece in piece_styles:
            piece_style = piece["style"]
            confidence = piece["confidence"]
            
            # Check if piece style matches or is compatible with overall style
            if piece_style == overall_style:
                matching_pieces += 1
                total_confidence += confidence
            elif piece_style in self.style_compatibility.get(overall_style, []):
                matching_pieces += 0.7  # Partial match for compatible styles
                total_confidence += confidence * 0.7
            else:
                # Check reverse compatibility
                if overall_style in self.style_compatibility.get(piece_style, []):
                    matching_pieces += 0.5
                    total_confidence += confidence * 0.5
        
        # Calculate weighted score
        if len(piece_styles) > 0:
            style_match_ratio = matching_pieces / len(piece_styles)
            avg_confidence = total_confidence / len(piece_styles)
            cohesion_score = (style_match_ratio * 0.7) + (avg_confidence * 0.3)
        else:
            cohesion_score = 0.5
        
        return round(min(cohesion_score, 1.0), 3)
    
    def _analyze_style_compatibility(self, piece_styles: List[Dict[str, Any]]) -> Dict[str, Any]:
        """Analyze compatibility between different pieces"""
        if len(piece_styles) < 2:
            return {"compatible_pairs": 0, "total_pairs": 0, "compatibility_ratio": 0.5}
        
        compatible_pairs = 0
        total_pairs = 0
        
        for i, piece1 in enumerate(piece_styles):
            for piece2 in piece_styles[i+1:]:
                total_pairs += 1
                style1, style2 = piece1["style"], piece2["style"]
                
                # Check if styles are compatible
                if (style1 == style2 or 
                    style2 in self.style_compatibility.get(style1, []) or
                    style1 in self.style_compatibility.get(style2, [])):
                    compatible_pairs += 1
        
        compatibility_ratio = compatible_pairs / total_pairs if total_pairs > 0 else 0.5
        
        return {
            "compatible_pairs": compatible_pairs,
            "total_pairs": total_pairs,
            "compatibility_ratio": round(compatibility_ratio, 3),
            "piece_count": len(piece_styles)
        }
    
    def _generate_cohesion_analysis(self, cohesion_score: float, overall_style: str) -> str:
        """Generate human-readable cohesion analysis"""
        if cohesion_score >= 0.8:
            return f"Excellent style cohesion - all pieces work harmoniously in the {overall_style} aesthetic"
        elif cohesion_score >= 0.6:
            return f"Good style cohesion - most pieces complement the {overall_style} look well"
        elif cohesion_score >= 0.4:
            return f"Moderate cohesion - some pieces may not fully align with the {overall_style} style"
        else:
            return f"Limited cohesion - consider pieces that better match the {overall_style} aesthetic"
    
    def classify_clothing_formality(self, image: Image.Image) -> Dict[str, float]:
        """
        Classify the formality level of clothing
        
        Args:
            image: PIL Image
            
        Returns:
            Formality scores
        """
        formality_levels = [
            "very casual", "casual", "smart casual", "business casual", 
            "semi formal", "formal", "very formal", "black tie"
        ]
        
        try:
            image_tensor = self.preprocess(image).unsqueeze(0).to(self.device)
            text_prompts = [f"a {level} outfit" for level in formality_levels]
            text_tokens = clip.tokenize(text_prompts).to(self.device)
            
            with torch.no_grad():
                image_features = self.model.encode_image(image_tensor)
                text_features = self.model.encode_text(text_tokens)
                
                similarities = torch.cosine_similarity(
                    image_features, text_features, dim=-1
                )
                
                probabilities = torch.softmax(similarities, dim=0)
            
            formality_scores = {}
            for level, prob in zip(formality_levels, probabilities):
                formality_scores[level] = float(prob)
            
            return formality_scores
            
        except Exception as e:
            logger.error(f"Error in formality classification: {e}")
            return {"casual": 0.5, "formal": 0.5}
    
    def analyze_seasonal_appropriateness(self, image: Image.Image) -> Dict[str, float]:
        """
        Analyze which seasons the outfit is appropriate for
        
        Args:
            image: PIL Image
            
        Returns:
            Seasonal appropriateness scores
        """
        seasons = ["spring", "summer", "fall", "winter"]
        
        try:
            image_tensor = self.preprocess(image).unsqueeze(0).to(self.device)
            text_prompts = [f"a {season} outfit" for season in seasons]
            text_tokens = clip.tokenize(text_prompts).to(self.device)
            
            with torch.no_grad():
                image_features = self.model.encode_image(image_tensor)
                text_features = self.model.encode_text(text_tokens)
                
                similarities = torch.cosine_similarity(
                    image_features, text_features, dim=-1
                )
                
                # Convert to scores (not probabilities to allow multiple seasons)
                scores = torch.sigmoid(similarities)
            
            seasonal_scores = {}
            for season, score in zip(seasons, scores):
                seasonal_scores[season] = float(score)
            
            return seasonal_scores
            
        except Exception as e:
            logger.error(f"Error in seasonal analysis: {e}")
            return {season: 0.5 for season in seasons}
    
    def get_style_recommendations(self, current_style: str, 
                                confidence: float) -> Dict[str, Any]:
        """
        Get style improvement recommendations
        
        Args:
            current_style: Current detected style
            confidence: Confidence in current classification
            
        Returns:
            Style recommendations
        """
        recommendations = []
        
        # If confidence is low, suggest clarifying the style
        if confidence < 0.6:
            recommendations.append({
                "type": "style_clarity",
                "message": "Consider adding more distinct pieces to clarify your style direction",
                "priority": "high"
            })
        
        # Suggest compatible styles
        compatible_styles = self.style_compatibility.get(current_style, [])
        if compatible_styles:
            recommendations.append({
                "type": "style_mixing",
                "message": f"You could also incorporate {compatible_styles[0]} elements for variety",
                "compatible_styles": compatible_styles[:3],
                "priority": "medium"
            })
        
        # General style tips based on current style
        style_tips = self._get_style_tips(current_style)
        if style_tips:
            recommendations.extend(style_tips)
        
        return {
            "current_style": current_style,
            "confidence": confidence,
            "recommendations": recommendations,
            "compatible_styles": compatible_styles
        }
    
    def _get_style_tips(self, style: str) -> List[Dict[str, str]]:
        """Get style-specific tips"""
        tips_map = {
            "formal": [
                {"type": "tip", "message": "Ensure all pieces are well-tailored and wrinkle-free", "priority": "high"},
                {"type": "tip", "message": "Choose classic colors like navy, black, or gray", "priority": "medium"}
            ],
            "casual": [
                {"type": "tip", "message": "Mix textures and layers for visual interest", "priority": "medium"},
                {"type": "tip", "message": "Comfortable fit is key for casual styling", "priority": "low"}
            ],
            "business": [
                {"type": "tip", "message": "Balance professional and approachable elements", "priority": "high"},
                {"type": "tip", "message": "Invest in quality basics for versatility", "priority": "medium"}
            ]
        }
        
        return tips_map.get(style, [])
    
    def health_check(self) -> Dict[str, Any]:
        """Perform health check on the style classifier"""
        try:
            # Create a dummy image for testing
            dummy_image = Image.new('RGB', (224, 224), color='blue')
            
            # Test classification
            result = self.classify_style(dummy_image)
            
            return {
                "status": "healthy",
                "model_loaded": self.model is not None,
                "device": self.device,
                "test_classification_success": result["classification_success"]
            }
            
        except Exception as e:
            return {
                "status": "unhealthy",
                "error": str(e),
                "model_loaded": self.model is not None,
                "device": self.device
            }