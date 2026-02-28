"""
Outfit Scorer - Main scoring engine combining all analyses
"""
import logging
import time
from typing import Dict, Any, List, Optional
from PIL import Image
import numpy as np

from .clothing_detector import ClothingDetector
from .color_analyzer import ColorAnalyzer
from .style_classifier import StyleClassifier
from ..config import settings

logger = logging.getLogger(__name__)

class OutfitScorer:
    """Main outfit scoring engine that combines all analysis models"""
    
    def __init__(self):
        self.clothing_detector = ClothingDetector()
        self.color_analyzer = ColorAnalyzer()
        self.style_classifier = StyleClassifier()
        self.score_weights = settings.OVERALL_SCORE_WEIGHTS
        
    def score_outfit(self, image: Image.Image, options: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Complete outfit scoring with all analysis components
        
        Args:
            image: PIL Image of the outfit
            options: Optional analysis parameters
            
        Returns:
            Comprehensive outfit scoring results
        """
        start_time = time.time()
        
        try:
            # Initialize options
            options = options or {}
            include_colors = options.get("include_colors", True)
            include_patterns = options.get("include_patterns", True)
            include_style = options.get("include_style", True)
            include_fit = options.get("include_fit", True)
            
            results = {
                "scores": {},
                "detected_items": [],
                "processing_time_ms": 0,
                "model_used": "fashion_analysis_v1",
                "analysis_components": {}
            }
            
            # Step 1: Detect clothing items
            logger.info("Starting clothing detection")
            detected_items = self.clothing_detector.detect_clothing_items(image)
            clothing_regions = self.clothing_detector.extract_clothing_regions(image, detected_items)
            
            results["detected_items"] = [
                {
                    "category": item.get("category", "unknown"),
                    "type": self._infer_clothing_type(item.get("category", "unknown")),
                    "confidence": item.get("confidence", 0.0),
                    "bbox": item.get("bbox", [])
                }
                for item in detected_items
            ]
            
            # Step 2: Color harmony analysis
            color_analysis = {}
            if include_colors:
                logger.info("Starting color analysis")
                color_analysis = self.color_analyzer.analyze_outfit_colors(image, clothing_regions)
                
            results["analysis_components"]["color_analysis"] = color_analysis
            
            # Step 3: Style cohesion analysis
            style_analysis = {}
            if include_style:
                logger.info("Starting style analysis")
                style_analysis = self.style_classifier.analyze_style_cohesion(image, clothing_regions)
                
            results["analysis_components"]["style_analysis"] = style_analysis
            
            # Step 4: Fit and proportion analysis
            fit_analysis = {}
            if include_fit:
                logger.info("Starting fit analysis")
                fit_analysis = self.clothing_detector.analyze_fit_proportions(
                    detected_items, image.size
                )
                
            results["analysis_components"]["fit_analysis"] = fit_analysis
            
            # Step 5: Calculate composite scores
            scores = self._calculate_composite_scores(
                color_analysis, style_analysis, fit_analysis, options
            )
            results["scores"] = scores
            
            # Calculate processing time
            processing_time = (time.time() - start_time) * 1000
            results["processing_time_ms"] = round(processing_time, 2)
            
            logger.info(f"Outfit scoring completed in {processing_time:.2f}ms")
            
            return results
            
        except Exception as e:
            logger.error(f"Error in outfit scoring: {e}")
            processing_time = (time.time() - start_time) * 1000
            
            return {
                "scores": {
                    "overall": {"value": 5.0, "confidence": 0.5},
                    "color_harmony": {"value": 5.0, "analysis": "Analysis failed"},
                    "style_cohesion": {"value": 5.0, "analysis": "Analysis failed"},
                    "fit_proportion": {"value": 5.0, "analysis": "Analysis failed"}
                },
                "detected_items": [],
                "processing_time_ms": round(processing_time, 2),
                "model_used": "fashion_analysis_v1",
                "error": str(e),
                "analysis_components": {}
            }
    
    def _calculate_composite_scores(self, color_analysis: Dict[str, Any], 
                                  style_analysis: Dict[str, Any],
                                  fit_analysis: Dict[str, Any],
                                  options: Dict[str, Any]) -> Dict[str, Any]:
        """Calculate composite scores from individual analyses"""
        
        # Color harmony score (0-10 scale)
        color_score = 5.0  # Default neutral score
        color_confidence = 0.5
        color_message = "Color analysis not available"
        
        if color_analysis and color_analysis.get("processing_success"):
            harmony = color_analysis.get("harmony_analysis", {})
            harmony_score = harmony.get("harmony_score", 0.5)
            
            # Convert to 0-10 scale
            color_score = harmony_score * 10
            color_confidence = min(harmony_score + 0.2, 1.0)
            color_message = harmony.get("analysis", "Color harmony analyzed")
        
        # Style cohesion score (0-10 scale)
        style_score = 5.0
        style_confidence = 0.5
        style_message = "Style analysis not available"
        
        if style_analysis and "cohesion_score" in style_analysis:
            cohesion_score = style_analysis.get("cohesion_score", 0.5)
            
            # Convert to 0-10 scale
            style_score = cohesion_score * 10
            style_confidence = style_analysis.get("overall_confidence", 0.5)
            style_message = style_analysis.get("analysis", "Style cohesion analyzed")
        
        # Fit and proportion score (0-10 scale)
        fit_score = 5.0
        fit_confidence = 0.7
        fit_message = "Fit analysis not available"
        
        if fit_analysis:
            fit_raw = fit_analysis.get("fit_score", 0.5)
            proportion_raw = fit_analysis.get("proportion_score", 0.5)
            
            # Combined fit score
            combined_fit = (fit_raw + proportion_raw) / 2
            fit_score = combined_fit * 10
            fit_confidence = 0.7  # Fit analysis has moderate confidence
            
            total_items = fit_analysis.get("total_items", 0)
            if total_items > 0:
                fit_message = f"Fit analysis for {total_items} clothing items"
            else:
                fit_message = "Limited clothing items for fit analysis"
        
        # Calculate overall score using weights
        overall_raw = (
            (color_score / 10) * self.score_weights.get("color_harmony", 0.3) +
            (style_score / 10) * self.score_weights.get("style_cohesion", 0.4) +
            (fit_score / 10) * self.score_weights.get("fit_proportion", 0.3)
        )
        
        overall_score = overall_raw * 10
        overall_confidence = (color_confidence + style_confidence + fit_confidence) / 3
        
        # Add bonus for well-detected items
        detected_count = len(options.get("detected_items", []))
        if detected_count >= 3:
            overall_score += 0.5  # Bonus for complete outfit
        
        # Ensure scores are within bounds
        overall_score = max(0.0, min(10.0, overall_score))
        color_score = max(0.0, min(10.0, color_score))
        style_score = max(0.0, min(10.0, style_score))
        fit_score = max(0.0, min(10.0, fit_score))
        
        return {
            "overall": {
                "value": round(overall_score, 1),
                "confidence": round(overall_confidence, 2)
            },
            "color_harmony": {
                "value": round(color_score, 1),
                "analysis": color_message,
                "confidence": round(color_confidence, 2)
            },
            "style_cohesion": {
                "value": round(style_score, 1),
                "analysis": style_message,
                "confidence": round(style_confidence, 2)
            },
            "fit_proportion": {
                "value": round(fit_score, 1),
                "analysis": fit_message,
                "confidence": round(fit_confidence, 2)
            }
        }
    
    def _infer_clothing_type(self, category: str) -> str:
        """Infer specific clothing type from category"""
        type_mapping = {
            "shirt": "shirt",
            "t-shirt": "t-shirt",
            "top": "blouse",
            "blouse": "blouse",
            "sweater": "sweater",
            "hoodie": "hoodie",
            "dress": "dress",
            "skirt": "skirt",
            "pants": "trousers",
            "jeans": "jeans",
            "shorts": "shorts",
            "leggings": "leggings",
            "jacket": "jacket",
            "coat": "coat",
            "blazer": "blazer",
            "cardigan": "cardigan",
            "vest": "vest",
            "shoes": "shoes",
            "sneakers": "sneakers",
            "boots": "boots",
            "sandals": "sandals",
            "heels": "heels"
        }
        
        return type_mapping.get(category.lower(), category)
    
    def quick_score_only(self, image: Image.Image) -> Dict[str, Any]:
        """
        Optimized quick scoring for high-throughput scenarios
        
        Args:
            image: PIL Image
            
        Returns:
            Simplified scoring results optimized for speed
        """
        start_time = time.time()
        
        try:
            # Simplified detection (fewer classes, faster inference)
            detected_items = self.clothing_detector.detect_clothing_items(image)
            
            # Quick color analysis (fewer colors)
            dominant_colors = self.color_analyzer.extract_dominant_colors(image, num_colors=3)
            color_harmony = self.color_analyzer.analyze_color_harmony(dominant_colors)
            
            # Quick style classification
            style_result = self.style_classifier.classify_style(image)
            
            # Simple fit analysis
            fit_result = self.clothing_detector.analyze_fit_proportions(detected_items, image.size)
            
            # Calculate quick scores
            color_score = color_harmony.get("harmony_score", 0.5) * 10
            style_score = style_result.get("confidence", 0.5) * 10
            fit_score = (fit_result.get("fit_score", 0.5) + fit_result.get("proportion_score", 0.5)) * 5
            
            overall_score = (color_score + style_score + fit_score) / 3
            
            processing_time = (time.time() - start_time) * 1000
            
            return {
                "scores": {
                    "overall": {"value": round(overall_score, 1), "confidence": 0.75},
                    "color_harmony": {"value": round(color_score, 1), "analysis": "Quick color analysis"},
                    "style_cohesion": {"value": round(style_score, 1), "analysis": f"Style: {style_result.get('primary_style', 'casual')}"},
                    "fit_proportion": {"value": round(fit_score, 1), "analysis": f"Detected {len(detected_items)} items"}
                },
                "detected_items": [
                    {
                        "category": item.get("category", "clothing"),
                        "type": self._infer_clothing_type(item.get("category", "clothing")),
                        "confidence": round(item.get("confidence", 0.0), 2)
                    }
                    for item in detected_items[:5]  # Limit to top 5
                ],
                "processing_time_ms": round(processing_time, 2),
                "model_used": "fashion_analysis_quick_v1"
            }
            
        except Exception as e:
            logger.error(f"Error in quick scoring: {e}")
            processing_time = (time.time() - start_time) * 1000
            
            return {
                "scores": {
                    "overall": {"value": 5.0, "confidence": 0.5},
                    "color_harmony": {"value": 5.0, "analysis": "Quick analysis failed"},
                    "style_cohesion": {"value": 5.0, "analysis": "Quick analysis failed"},
                    "fit_proportion": {"value": 5.0, "analysis": "Quick analysis failed"}
                },
                "detected_items": [],
                "processing_time_ms": round(processing_time, 2),
                "model_used": "fashion_analysis_quick_v1",
                "error": str(e)
            }
    
    def get_detailed_analysis(self, image: Image.Image) -> Dict[str, Any]:
        """
        Get detailed analysis with recommendations and insights
        
        Args:
            image: PIL Image
            
        Returns:
            Detailed analysis with recommendations
        """
        # Get full scoring
        results = self.score_outfit(image)
        
        # Add detailed recommendations
        recommendations = self._generate_recommendations(results)
        results["recommendations"] = recommendations
        
        # Add detailed insights
        insights = self._generate_insights(results)
        results["insights"] = insights
        
        return results
    
    def _generate_recommendations(self, results: Dict[str, Any]) -> List[Dict[str, Any]]:
        """Generate styling recommendations based on analysis"""
        recommendations = []
        scores = results.get("scores", {})
        
        # Color recommendations
        color_score = scores.get("color_harmony", {}).get("value", 5.0)
        if color_score < 6.0:
            recommendations.append({
                "category": "color",
                "priority": "high",
                "suggestion": "Try incorporating more harmonious colors - consider complementary or analogous color schemes",
                "specific_tips": [
                    "Use the 60-30-10 rule for color distribution",
                    "Add neutral colors to balance bright ones",
                    "Consider your skin tone when choosing colors"
                ]
            })
        
        # Style recommendations
        style_score = scores.get("style_cohesion", {}).get("value", 5.0)
        if style_score < 6.0:
            recommendations.append({
                "category": "style",
                "priority": "medium",
                "suggestion": "Mix pieces that share similar style elements for better cohesion",
                "specific_tips": [
                    "Ensure formality levels match across pieces",
                    "Consider the overall aesthetic you want to achieve",
                    "Balance statement pieces with basics"
                ]
            })
        
        # Fit recommendations
        fit_score = scores.get("fit_proportion", {}).get("value", 5.0)
        if fit_score < 6.0:
            recommendations.append({
                "category": "fit",
                "priority": "high",
                "suggestion": "Focus on well-fitted pieces that flatter your proportions",
                "specific_tips": [
                    "Ensure clothes fit properly at shoulders and waist",
                    "Balance loose and fitted pieces",
                    "Consider professional tailoring for key items"
                ]
            })
        
        return recommendations
    
    def _generate_insights(self, results: Dict[str, Any]) -> Dict[str, Any]:
        """Generate styling insights from the analysis"""
        analysis_components = results.get("analysis_components", {})
        
        insights = {
            "color_insights": {},
            "style_insights": {},
            "overall_insights": {}
        }
        
        # Color insights
        color_analysis = analysis_components.get("color_analysis", {})
        if color_analysis and color_analysis.get("processing_success"):
            harmony = color_analysis.get("harmony_analysis", {})
            insights["color_insights"] = {
                "dominant_scheme": harmony.get("harmony_type", "unknown"),
                "temperature": harmony.get("temperature", {}).get("temperature", "balanced"),
                "color_count": len(color_analysis.get("overall_colors", []))
            }
        
        # Style insights
        style_analysis = analysis_components.get("style_analysis", {})
        if style_analysis:
            insights["style_insights"] = {
                "primary_style": style_analysis.get("overall_style", "casual"),
                "style_confidence": style_analysis.get("overall_confidence", 0.5),
                "piece_count": len(style_analysis.get("piece_styles", []))
            }
        
        # Overall insights
        overall_score = results.get("scores", {}).get("overall", {}).get("value", 5.0)
        insights["overall_insights"] = {
            "outfit_rating": "excellent" if overall_score >= 8 else 
                           "good" if overall_score >= 6 else 
                           "fair" if overall_score >= 4 else "needs_improvement",
            "processing_time": results.get("processing_time_ms", 0),
            "detected_items": len(results.get("detected_items", []))
        }
        
        return insights
    
    def health_check(self) -> Dict[str, Any]:
        """Comprehensive health check for all components"""
        try:
            # Check individual components
            detector_health = self.clothing_detector.health_check()
            color_health = {"status": "healthy"}  # Color analyzer doesn't have external dependencies
            style_health = self.style_classifier.health_check()
            
            # Overall health
            all_healthy = all(
                health.get("status") == "healthy" 
                for health in [detector_health, color_health, style_health]
            )
            
            return {
                "status": "healthy" if all_healthy else "degraded",
                "components": {
                    "clothing_detector": detector_health,
                    "color_analyzer": color_health,
                    "style_classifier": style_health
                },
                "model_info": {
                    "name": "Fashion Analysis Ensemble",
                    "version": "1.0.0",
                    "capabilities": [
                        "outfit_scoring",
                        "clothing_detection", 
                        "color_harmony_analysis",
                        "style_classification",
                        "fit_analysis"
                    ]
                }
            }
            
        except Exception as e:
            return {
                "status": "unhealthy",
                "error": str(e),
                "components": {},
                "model_info": {}
            }