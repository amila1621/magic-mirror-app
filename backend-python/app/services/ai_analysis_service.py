"""
AI Analysis Service - Enhanced Python Implementation
"""

import asyncio
import base64
import hashlib
import json
import logging
from io import BytesIO
from typing import Dict, Any, Optional, Tuple
from PIL import Image, ImageOps
import cv2
import numpy as np
from anthropic import AsyncAnthropic
import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.cache_decorators import cache_result, cache_if_successful
from app.services.cache_service import cache_service, CacheKeys

settings = get_settings()
logger = logging.getLogger(__name__)

class AIAnalysisService:
    """Enhanced AI analysis service with image processing and Claude integration"""
    
    def __init__(self):
        self.client = AsyncAnthropic(api_key=settings.CLAUDE_API_KEY)
        self.max_image_size = (800, 800)  # Max dimensions for API efficiency
        self.supported_formats = ['JPEG', 'PNG', 'WEBP', 'JPG']
        
    async def analyze_outfit(self, image_data: bytes, user_preferences: Optional[Dict] = None) -> Dict[str, Any]:
        """
        Analyze outfit from image data with enhanced processing
        
        Args:
            image_data: Raw image bytes
            user_preferences: Optional user style preferences for personalization
            
        Returns:
            Analysis results with insights, suggestions, and wardrobe items
        """
        try:
            # Step 1: Image preprocessing and validation
            processed_image, image_info = await self._process_image(image_data)
            
            # Step 2: Generate image hash for caching/deduplication
            image_hash = self._generate_image_hash(image_data)
            
            # Step 3: Check cache for existing analysis
            cache_key = CacheKeys.ai_analysis_result(image_hash)
            cached_result = await cache_service.get(cache_key)
            
            if cached_result and cached_result.get('success'):
                logger.info(f"Using cached analysis for image hash: {image_hash}")
                return cached_result
            
            # Step 4: Claude AI analysis with enhanced prompting
            analysis_result = await self._analyze_with_claude(
                processed_image, 
                user_preferences,
                image_info
            )
            
            # Step 5: Extract wardrobe items from analysis
            wardrobe_items = self._extract_wardrobe_items(analysis_result)
            
            result = {
                'success': True,
                'analysis': analysis_result,
                'wardrobe_items': wardrobe_items,
                'image_hash': image_hash,
                'processing_info': image_info,
                'confidence_score': self._calculate_confidence_score(analysis_result)
            }
            
            # Cache successful analysis for 24 hours
            if result['success']:
                await cache_service.set(cache_key, result, ttl=86400)
                logger.info(f"Cached analysis result for image hash: {image_hash}")
            
            return result
            
        except ValueError as e:
            logger.warning(f"Validation error in outfit analysis: {str(e)}")
            return {
                'success': False,
                'error': 'validation_error',
                'message': str(e)
            }
        except Exception as e:
            logger.error(f"Error in outfit analysis: {str(e)}", exc_info=True)
            return {
                'success': False,
                'error': 'analysis_error', 
                'message': 'AI analysis service temporarily unavailable'
            }
    
    async def _process_image(self, image_data: bytes) -> Tuple[bytes, Dict[str, Any]]:
        """
        Process and optimize image for AI analysis
        
        Returns:
            Tuple of (processed_image_bytes, image_info)
        """
        try:
            # Open image with PIL
            image = Image.open(BytesIO(image_data))
            original_format = image.format
            original_size = image.size
            
            # Validate image
            if original_format not in self.supported_formats:
                raise ValueError(f"Unsupported image format: {original_format}")
            
            # Convert to RGB if necessary
            if image.mode in ('RGBA', 'P'):
                image = image.convert('RGB')
            
            # Auto-orient based on EXIF data
            image = ImageOps.exif_transpose(image)
            
            # Intelligent resizing with aspect ratio preservation
            image = self._smart_resize(image)
            
            # Enhance image quality for AI analysis
            image = self._enhance_image_quality(image)
            
            # Convert to optimized JPEG
            output_buffer = BytesIO()
            image.save(output_buffer, format='JPEG', quality=85, optimize=True)
            processed_bytes = output_buffer.getvalue()
            
            # Calculate compression ratio
            compression_ratio = len(processed_bytes) / len(image_data)
            
            image_info = {
                'original_size': original_size,
                'processed_size': image.size,
                'original_format': original_format,
                'processed_format': 'JPEG',
                'original_file_size': len(image_data),
                'processed_file_size': len(processed_bytes),
                'compression_ratio': compression_ratio
            }
            
            logger.info(f"Image processed: {original_size} -> {image.size}, "
                       f"compression: {compression_ratio:.2f}")
            
            return processed_bytes, image_info
            
        except Exception as e:
            raise ValueError(f"Image processing failed: {str(e)}")
    
    def _smart_resize(self, image: Image.Image) -> Image.Image:
        """Intelligently resize image maintaining aspect ratio"""
        width, height = image.size
        max_width, max_height = self.max_image_size
        
        # If already smaller than max size, return as-is
        if width <= max_width and height <= max_height:
            return image
        
        # Calculate scaling ratio
        width_ratio = max_width / width
        height_ratio = max_height / height
        ratio = min(width_ratio, height_ratio)
        
        new_width = int(width * ratio)
        new_height = int(height * ratio)
        
        # Use high-quality resampling
        return image.resize((new_width, new_height), Image.Resampling.LANCZOS)
    
    def _enhance_image_quality(self, image: Image.Image) -> Image.Image:
        """Enhance image quality for better AI analysis"""
        try:
            # Convert PIL to OpenCV format
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            
            # Apply subtle sharpening
            kernel = np.array([[-1,-1,-1], [-1,9,-1], [-1,-1,-1]])
            cv_image = cv2.filter2D(cv_image, -1, kernel * 0.1)
            
            # Enhance contrast slightly
            cv_image = cv2.convertScaleAbs(cv_image, alpha=1.1, beta=5)
            
            # Convert back to PIL
            enhanced_image = Image.fromarray(cv2.cvtColor(cv_image, cv2.COLOR_BGR2RGB))
            
            return enhanced_image
        except Exception as e:
            logger.warning(f"Image enhancement failed, using original: {e}")
            return image
    
    def _generate_image_hash(self, image_data: bytes) -> str:
        """Generate SHA-256 hash for image deduplication"""
        return hashlib.sha256(image_data).hexdigest()[:16]
    
    async def _analyze_with_claude(
        self, 
        image_data: bytes, 
        user_preferences: Optional[Dict] = None,
        image_info: Optional[Dict] = None
    ) -> Dict[str, Any]:
        """
        Analyze outfit using Claude AI with enhanced prompting
        """
        # Encode image to base64
        base64_image = base64.b64encode(image_data).decode('utf-8')
        
        # Build personalized prompt
        prompt = self._build_analysis_prompt(user_preferences)
        
        try:
            # Rate limiting
            await self._enforce_rate_limit()
            
            # Make API request with retry logic
            response = await self._make_claude_request(base64_image, prompt)
            
            # Parse and validate response
            return self._parse_claude_response(response)
            
        except Exception as e:
            logger.error(f"Claude API error: {str(e)}")
            raise
    
    def _build_analysis_prompt(self, user_preferences: Optional[Dict] = None) -> str:
        """Build personalized analysis prompt based on user preferences"""
        
        base_prompt = """
        As an expert fashion consultant and stylist, analyze this outfit image with professional insight and honesty.
        
        **ANALYSIS FRAMEWORK:**
        
        1. **Outfit Validation**: First, confirm this image contains a clear fashion outfit or clothing ensemble.
        
        2. **Overall Style Assessment** (0.0-1.0 rating):
           - Style coherence and intentionality
           - Color harmony and coordination  
           - Proportional balance and fit
           - Contemporary relevance vs. timeless appeal
           - Overall visual impact and confidence level
        
        3. **Detailed Analysis**:
           - **Colors**: Primary and accent colors with hex codes
           - **Style Category**: Fashion style classification
           - **Formality Level**: Occasion appropriateness
           - **Fit & Silhouette**: How well pieces work together
           - **Seasonal Suitability**: Climate and timing considerations
        
        4. **Individual Garment Identification**:
           - List each visible clothing item with attributes
           - Include: type, color, pattern, material (if identifiable)
           - Estimate formality level and suitable occasions
        
        5. **Improvement Suggestions**:
           - Quick styling adjustments
           - Alternative piece recommendations  
           - Occasion-specific adaptations
           - Confidence-building tips
        """
        
        # Add personalization based on user preferences
        if user_preferences:
            style_prefs = user_preferences.get('preferred_styles', [])
            color_prefs = user_preferences.get('favorite_colors', [])
            occasions = user_preferences.get('common_occasions', [])
            
            if style_prefs:
                base_prompt += f"\n**USER STYLE PREFERENCES**: {', '.join(style_prefs)}"
            if color_prefs:
                base_prompt += f"\n**PREFERRED COLORS**: {', '.join(color_prefs)}"
            if occasions:
                base_prompt += f"\n**COMMON OCCASIONS**: {', '.join(occasions)}"
        
        base_prompt += """
        
        **RESPONSE FORMAT**: Return ONLY valid JSON with this exact structure:
        
        {
            "outfit_detected": true,
            "overall_rating": 0.85,
            "insights": {
                "style_assessment": {
                    "primary_style": "modern casual",
                    "style_confidence": 0.9,
                    "style_notes": "Well-coordinated pieces that work harmoniously"
                },
                "color_analysis": {
                    "primary_color": {"name": "navy", "hex": "#1a237e"},
                    "accent_colors": [{"name": "white", "hex": "#ffffff"}],
                    "color_harmony": 0.9,
                    "color_notes": "Classic color combination with strong contrast"
                },
                "fit_analysis": {
                    "fit_rating": 0.8,
                    "silhouette": "well-proportioned",
                    "fit_notes": "Pieces complement body proportions effectively"
                },
                "occasion_analysis": {
                    "formality_level": "smart casual",
                    "suitable_occasions": ["work", "casual dining", "social events"],
                    "season": "transitional",
                    "appropriateness_rating": 0.9
                }
            },
            "garments": [
                {
                    "type": "shirt",
                    "category": "tops", 
                    "color": "navy",
                    "color_hex": "#1a237e",
                    "pattern": "solid",
                    "material_estimate": "cotton",
                    "formality": "casual",
                    "fit_style": "regular"
                }
            ],
            "suggestions": [
                {
                    "category": "styling",
                    "priority": "medium",
                    "suggestion": "Add a statement accessory for visual interest"
                }
            ]
        }
        """
        
        return base_prompt
    
    async def _enforce_rate_limit(self):
        """Enforce rate limiting for Claude API"""
        # Simple rate limiting - could be enhanced with Redis
        await asyncio.sleep(0.5)  # Minimum delay between requests
    
    async def _make_claude_request(self, base64_image: str, prompt: str) -> str:
        """Make request to Claude API with retry logic"""
        max_retries = 3
        base_delay = 2
        
        for attempt in range(max_retries):
            try:
                message = await self.client.messages.create(
                    model=settings.CLAUDE_MODEL,
                    max_tokens=2000,
                    messages=[
                        {
                            "role": "user", 
                            "content": [
                                {"type": "text", "text": prompt},
                                {
                                    "type": "image",
                                    "source": {
                                        "type": "base64",
                                        "media_type": "image/jpeg", 
                                        "data": base64_image
                                    }
                                }
                            ]
                        }
                    ]
                )
                
                return message.content[0].text
                
            except Exception as e:
                # Handle specific Anthropic API errors
                if hasattr(e, 'status_code'):
                    if e.status_code == 400 and 'credit balance is too low' in str(e):
                        logger.error("Claude API credit balance insufficient")
                        raise HTTPException(
                            status_code=503,
                            detail="AI analysis service temporarily unavailable due to insufficient API credits. Please contact support."
                        )
                    elif e.status_code == 401:
                        logger.error("Claude API authentication failed")
                        raise HTTPException(
                            status_code=503,
                            detail="AI analysis service authentication error. Please contact support."
                        )
                    elif e.status_code == 429:
                        logger.error("Claude API rate limit exceeded")
                        raise HTTPException(
                            status_code=503,
                            detail="AI analysis service is experiencing high demand. Please try again in a few minutes."
                        )
                
                if attempt < max_retries - 1:
                    delay = base_delay * (2 ** attempt)
                    logger.warning(f"Claude API attempt {attempt + 1} failed, retrying in {delay}s: {e}")
                    await asyncio.sleep(delay)
                    continue
                else:
                    logger.error(f"Claude API failed after {max_retries} attempts: {e}")
                    raise HTTPException(
                        status_code=503,
                        detail="AI analysis service temporarily unavailable. Please try again later."
                    )
    
    def _parse_claude_response(self, response_text: str) -> Dict[str, Any]:
        """Parse and validate Claude's JSON response"""
        try:
            # Extract JSON from response
            json_start = response_text.find('{')
            json_end = response_text.rfind('}') + 1
            
            if json_start == -1 or json_end == 0:
                raise ValueError("No JSON found in response")
            
            json_str = response_text[json_start:json_end]
            
            # Parse JSON
            data = json.loads(json_str)
            
            # Validate required fields
            if not data.get('outfit_detected', False):
                raise ValueError("No outfit detected in image")
            
            return data
            
        except json.JSONDecodeError as e:
            logger.error(f"JSON parsing failed: {e}, Raw response: {response_text[:500]}")
            raise ValueError("Invalid response format from AI service")
        except Exception as e:
            logger.error(f"Response parsing error: {e}")
            raise
    
    def _extract_wardrobe_items(self, analysis_result: Dict[str, Any]) -> list:
        """Extract individual wardrobe items from analysis"""
        garments = analysis_result.get('garments', [])
        wardrobe_items = []
        
        for garment in garments:
            # Map to WardrobeItemData Pydantic schema format
            # Handle both old field names (item_type) and new field names (type)
            item = {
                'type': garment.get('type') or garment.get('item_type', 'unknown'),  # Pydantic field name
                'category': garment.get('category') or garment.get('item_category', 'unknown'),  # Pydantic field name
                'color': garment.get('color') or garment.get('primary_color', 'unknown'),  # Pydantic field name
                'color_hex': garment.get('color_hex') or garment.get('color_hex_code'),  # Pydantic field name
                'pattern': garment.get('pattern', 'solid'),
                'material_estimate': garment.get('material_estimate') or garment.get('material'),  # Pydantic field name
                'formality': garment.get('formality') or garment.get('formality_level', 'casual'),  # Pydantic field name
                'fit_style': garment.get('fit_style', 'regular'),
                'confidence': garment.get('confidence') or garment.get('ai_confidence', 0.8)  # Pydantic field name
            }
            wardrobe_items.append(item)
        
        return wardrobe_items
    
    def _calculate_confidence_score(self, analysis_result: Dict[str, Any]) -> float:
        """Calculate overall confidence score for the analysis"""
        try:
            overall_rating = analysis_result.get('overall_rating', 0.7)
            insights = analysis_result.get('insights', {})
            
            # Extract confidence from various analysis components
            style_conf = insights.get('style_assessment', {}).get('style_confidence', 0.7)
            color_conf = insights.get('color_analysis', {}).get('color_harmony', 0.7) 
            fit_conf = insights.get('fit_analysis', {}).get('fit_rating', 0.7)
            
            # Weight average
            confidence = (overall_rating * 0.4 + style_conf * 0.3 + 
                         color_conf * 0.15 + fit_conf * 0.15)
            
            return round(confidence, 2)
            
        except Exception:
            return 0.7  # Default confidence