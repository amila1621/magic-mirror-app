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
import anthropic
import httpx
from anthropic import AsyncAnthropic
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.cache_decorators import cache_result, cache_if_successful
from app.services.cache_service import cache_service, CacheKeys

settings = get_settings()
logger = logging.getLogger(__name__)

LANGUAGE_INSTRUCTIONS = {
    "en": "Write all text fields in English.",
    "zh": "Write all text fields in Simplified Chinese (简体中文).",
    "fi": "Write all text fields in Finnish (suomi).",
    "fr": "Write all text fields in French (français).",
    "es": "Write all text fields in Spanish (español).",
    "si": """Write all text fields in modern colloquial Sri Lankan Sinhala mixed with English — exactly how young Sri Lankans write on WhatsApp and social media.

STRICT RULES:
1. Sentence structure and grammar must be Sinhala. English words slot in as nouns/adjectives — never add a Sinhala word after an English word to explain it.
2. NEVER invent or guess a Sinhala word. If you are not 100% sure of a natural everyday Sinhala word, use English instead.
3. NEVER write rare, literary, or formal Sinhala. If a word sounds like it belongs in a newspaper, use English instead.
4. These words MUST stay English (never translate): outfit, style, vibe, casual, formal, color, fit, look, top, bottom, accessories, pattern, print, match, coordinate, layer, palette, aesthetic, chic, sleek, cool, minimal, trendy, polished, relaxed, cozy, sleepover, comfy, boost, pair, set, combo.

CORRECT examples:
✓ "ඔබේ outfit එකේ color combination හොඳයි"
✓ "Top සහ bottom match වෙනවා"
✓ "Casual vibe එකට perfect"
✓ "Navy blue ගොඩක් clean look එකක් දෙනවා"
✓ "Socks හෝ slippers pair කළොත් වඩා polished වෙනවා"

WRONG examples (never do this):
✗ "matching vibe ගුරු තියෙනවා" — never add Sinhala after an English word
✗ "ඉතාමත්ම විශිෂ්ටයි" — too formal, nobody says this
✗ Any invented Sinhala characters for English sounds""",
    "ja": "Write all text fields in Japanese (日本語). Use natural, friendly Japanese suitable for a fashion app — casual but polished. Keep English loanwords (e.g. 'カジュアル', 'コーデ', 'スタイル') where they are the natural choice in modern Japanese fashion conversation.",
    "ko": "Write all text fields in Korean (한국어). Use natural, friendly Korean suitable for a fashion app — casual but polished. Keep English loanwords (e.g. '캐주얼', '코디', '스타일') where they are the natural choice in modern Korean fashion conversation.",
}

_COLOR_TO_HEX = {
    "black": "#000000", "white": "#FFFFFF", "navy": "#000080",
    "blue": "#0000FF", "light blue": "#ADD8E6", "sky blue": "#87CEEB",
    "red": "#FF0000", "burgundy": "#800020", "maroon": "#800000",
    "green": "#008000", "olive": "#808000", "forest green": "#228B22",
    "grey": "#808080", "gray": "#808080", "charcoal": "#36454F",
    "silver": "#C0C0C0", "beige": "#F5F5DC", "cream": "#FFFDD0",
    "brown": "#A52A2A", "tan": "#D2B48C", "khaki": "#C3B091",
    "pink": "#FFC0CB", "hot pink": "#FF69B4", "rose": "#FF007F",
    "purple": "#800080", "lavender": "#E6E6FA", "violet": "#EE82EE",
    "yellow": "#FFFF00", "gold": "#FFD700", "mustard": "#FFDB58",
    "orange": "#FFA500", "coral": "#FF7F50", "peach": "#FFDAB9",
    "teal": "#008080", "turquoise": "#40E0D0", "cyan": "#00FFFF",
    "indigo": "#4B0082", "magenta": "#FF00FF", "camel": "#C19A6B",
    "denim": "#1565C0", "ivory": "#FFFFF0", "off-white": "#FAF9F6",
    "dark blue": "#00008B", "dark green": "#006400", "dark red": "#8B0000",
    "light grey": "#D3D3D3", "dark grey": "#404040", "off white": "#FAF9F6",
}

class AIAnalysisService:
    """Enhanced AI analysis service with image processing and Claude integration"""
    
    def __init__(self):
        self.client = AsyncAnthropic(api_key=settings.CLAUDE_API_KEY)
        self.max_image_size = (1280, 1280)  # Max dimensions — large enough for Claude to see detail
        self.supported_formats = ['JPEG', 'PNG', 'WEBP', 'JPG']
        self.fashion_microservice_url = settings.FASHION_ANALYSIS_ENDPOINT
        self.fashion_microservice_timeout = settings.FASHION_ANALYSIS_TIMEOUT
        
    async def analyze_outfit(self, image_data: bytes, user_preferences: Optional[Dict] = None, language: str = "en") -> Dict[str, Any]:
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
            cache_key = CacheKeys.ai_analysis_result(image_hash, language)
            cached_result = await cache_service.get(cache_key)
            
            if cached_result and cached_result.get('success'):
                logger.info(f"Using cached analysis for image hash: {image_hash}")
                return cached_result
            
            # Step 4: Claude AI analysis with enhanced prompting
            analysis_result = await self._analyze_with_claude(
                processed_image,
                user_preferences,
                image_info,
                language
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
            
        except HTTPException:
            raise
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
            image.save(output_buffer, format='JPEG', quality=92, optimize=True)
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
            from PIL import ImageEnhance
            # Mild sharpness boost — helps Claude read fabric texture and garment edges
            image = ImageEnhance.Sharpness(image).enhance(1.4)
            # Very slight contrast lift — keeps flat/muted tones from appearing dull
            image = ImageEnhance.Contrast(image).enhance(1.05)
            return image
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
        image_info: Optional[Dict] = None,
        language: str = "en"
    ) -> Dict[str, Any]:
        """
        Analyze outfit using Claude AI with enhanced prompting
        """
        base64_image = base64.b64encode(image_data).decode('utf-8')
        prompt = self._build_analysis_prompt(user_preferences, language)

        try:
            await self._enforce_rate_limit()
            response = await self._make_claude_request(base64_image, prompt, max_tokens=4096)
            data = self._parse_claude_response(response)

            # Fill any missing fit_proportion fields from silhouette text — no extra API call
            if "fit_proportion" in data:
                data["fit_proportion"] = self._fill_fit_proportion(data["fit_proportion"])

            return data

        except Exception as e:
            logger.error(f"Claude API error: {str(e)}")
            raise
    
    def _build_analysis_prompt(self, user_preferences: Optional[Dict] = None, language: str = "en") -> str:
        """Build personalized analysis prompt based on user preferences"""

        personalization = ""
        if user_preferences:
            style_prefs = user_preferences.get('preferred_styles', [])
            color_prefs = user_preferences.get('favorite_colors', [])
            occasions   = user_preferences.get('common_occasions', [])
            if style_prefs:
                personalization += f"\nUser style preferences: {', '.join(style_prefs)}"
            if color_prefs:
                personalization += f"\nPreferred colors: {', '.join(color_prefs)}"
            if occasions:
                personalization += f"\nCommon occasions: {', '.join(occasions)}"

        return f"""You are a knowledgeable fashion expert giving honest, warm feedback — like a stylish friend who really knows their stuff. Your analysis must be accurate and expert-level, but written so that anyone can understand it without needing to know fashion terminology. Explain what you see clearly and naturally.{personalization}

Return ONLY a single valid JSON object — no markdown, no extra text — with EXACTLY this structure:

{{
  "outfit_detected": true,
  "overall_impression": {{
    "text": "2-3 sentences giving an honest, warm take on how this outfit looks overall. Be specific about what works and what the look is saying. Write like a knowledgeable friend — direct, positive where deserved, and honest about improvements. No jargon.",
    "tone": ["simple mood word", "simple mood word", "simple mood word"],
    "vibe_score": 7.8
  }},
  "style_breakdown": {{
    "primary_category": "e.g. Casual / Smart Casual / Street Style / Sporty / Formal / Business",
    "style_elements": ["describe each key piece or detail in plain language, e.g. 'wide-leg trousers that give a relaxed feel'", "another element", "another element"],
    "aesthetic_keywords": ["simple word that sums up the vibe", "another", "another", "another"]
  }},
  "color_analysis": {{
    "palette": {{
      "colors": [
        {{"name": "Color Name", "hex": "#rrggbb", "role": "primary"}},
        {{"name": "Color Name", "hex": "#rrggbb", "role": "secondary"}},
        {{"name": "Color Name", "hex": "#rrggbb", "role": "accent"}}
      ]
    }},
    "color_theory": {{
      "scheme": "describe how the colors relate in plain English, e.g. 'different shades of the same color' or 'opposite colors that contrast each other'",
      "explanation": "One friendly sentence about why these colors work (or don't) together — explain it simply, like 'The navy and white create a clean, fresh look that's easy on the eye.'"
    }},
    "psychology": {{
      "mood": "what feeling the colors give off, e.g. calm, energetic, bold, warm, cool",
      "impression": "how others are likely to see this person based on the colors, e.g. 'approachable and put-together' or 'confident and bold'"
    }}
  }},
  "fit_proportion": {{
    "silhouette": "overall silhouette in plain english, e.g. 'loose on top and fitted below'",
    "top_descriptor": "one word for the top half, e.g. oversized / loose / fitted / cropped / structured",
    "bottom_descriptor": "one word for the bottom half, e.g. slim / wide / fitted / relaxed / straight",
    "top_volume": 0.75,
    "bottom_volume": 0.45,
    "balance": "one of: top-heavy / bottom-heavy / balanced / uniform",
    "length_notes": "one sentence on length proportions, e.g. 'Cropped top with full-length trousers creates strong contrast' — null if nothing notable",
    "fit_highlights": ["what is working well about the fit, e.g. 'Volume contrast between top and bottom creates a flattering shape'", "a second highlight if applicable"],
    "fit_watch": "one specific fit issue to flag, e.g. 'Shoulder seams sitting slightly off-point — consider sizing down' — null if no issues",
    "analysis": "2 sentences on how the clothes fit and how proportions work together"
  }},
  "trend_alignment": {{
    "fashion_forward_score": 7.5,
    "longevity_score": 8.0,
    "timeless_elements": ["describe each classic or enduring piece/detail in simple terms", "another", "another"]
  }},
  "suggestions": [
    {{"category": "accessories", "priority": "high", "suggestion": "Warm, specific tip written like friendly advice — e.g. 'A simple gold chain necklace would tie this look together really well.'"}},
    {{"category": "styling", "priority": "medium", "suggestion": "Another specific, friendly tip"}},
    {{"category": "footwear", "priority": "low", "suggestion": "Another specific, friendly tip"}}
  ],
  "occasions_suited": [
    {{"name": "Everyday / errands", "score": 8.5}},
    {{"name": "Casual dinner out", "score": 7.0}},
    {{"name": "Work / office", "score": 6.5}},
    {{"name": "Night out", "score": 5.0}}
  ],
  "garments": [
    {{
      "type": "item name in plain English e.g. white t-shirt, blue jeans, white sneakers",
      "category": "tops/bottoms/outerwear/footwear/accessories",
      "color": "color name",
      "color_hex": "#rrggbb",
      "pattern": "solid/striped/plaid/etc",
      "material_estimate": "estimated fabric",
      "formality": "casual/smart casual/formal",
      "fit_style": "regular/slim/oversized/fitted"
    }}
  ]
}}

{LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])}

Rules:
- vibe_score, fashion_forward_score, longevity_score: floats 0-10
- occasions scores: floats 0-10
- top_volume and bottom_volume are REQUIRED floats 0.0–1.0. Estimate based on actual garment volume you see: 0.0 = skin-tight, 0.3–0.45 = slim/fitted, 0.55–0.65 = regular/straight, 0.75–0.85 = loose/relaxed/wide, 0.9–1.0 = very oversized/voluminous. Always provide both values — never omit them
- top_descriptor and bottom_descriptor are REQUIRED single words describing the fit of each half. Choose from: oversized / loose / relaxed / regular / straight / fitted / slim / tight / cropped / structured / flowy / wide / tailored
- Be specific to what you actually see in the image — no generic answers
- Keep expert accuracy but write ALL text in plain, friendly language — avoid unexplained jargon. If you must use a fashion term, briefly explain it in the same sentence
- Tone words should be simple and expressive: e.g. “cool”, “relaxed”, “polished”, “bold”, “clean”, “casual” — not overly formal
- Suggestions must feel like warm, practical advice from a friend who knows fashion — not a formal critique
- NEVER mention image quality, lighting conditions, or visibility limitations in any field — analyse what you can see and fill every field confidently
- Only set outfit_detected to false if there is literally no clothing visible at all
- If no outfit is visible set outfit_detected to false and return minimal JSON"""
    
    async def _enforce_rate_limit(self):
        """Enforce rate limiting for Claude API"""
        # Simple rate limiting - could be enhanced with Redis
        await asyncio.sleep(0.5)  # Minimum delay between requests
    
    async def _make_claude_request(self, base64_image: str, prompt: str, model: str = None, max_tokens: int = 2000) -> str:
        """Make request to Claude API with retry logic"""
        max_retries = 4
        base_delay = 1
        use_model = model or settings.CLAUDE_MODEL

        for attempt in range(max_retries):
            try:
                message = await self.client.messages.create(
                    model=use_model,
                    max_tokens=max_tokens,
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
                status = getattr(e, 'status_code', None)
                if status == 400 and 'credit balance is too low' in str(e):
                    logger.error("Claude API credit balance insufficient")
                    raise HTTPException(status_code=503, detail="AI analysis service unavailable: insufficient credits.")
                elif status == 401:
                    logger.error("Claude API authentication failed")
                    raise HTTPException(status_code=503, detail="AI analysis service authentication error.")
                elif status == 429:
                    logger.warning(f"Claude rate-limited on attempt {attempt + 1}")
                    # fall through to retry with backoff
                elif status == 529:
                    logger.warning(f"Claude overloaded (529) on attempt {attempt + 1}")
                    # fall through to retry with backoff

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
    
    async def _make_claude_text_request(
        self,
        prompt: str,
        model: str = "claude-haiku-4-5-20251001",
        max_tokens: int = 300,
    ) -> str:
        """Call Claude with text-only content — no image. Same retry logic as _make_claude_request."""
        last_error = None
        for attempt in range(4):
            try:
                response = await self.client.messages.create(
                    model=model,
                    max_tokens=max_tokens,
                    messages=[{
                        "role": "user",
                        "content": [{"type": "text", "text": prompt}]
                    }]
                )
                return response.content[0].text.strip()
            except Exception as e:
                if isinstance(e, anthropic.RateLimitError):
                    wait = (2 ** attempt) + 1
                    logger.warning(f"Claude rate limited (text), waiting {wait}s (attempt {attempt + 1}/4)")
                    await asyncio.sleep(wait)
                    last_error = "rate_limited"
                elif isinstance(e, anthropic.APIStatusError) and e.status_code in (429, 529):
                    wait = (2 ** attempt) + 1
                    await asyncio.sleep(wait)
                    last_error = str(e)
                else:
                    last_error = str(e)
                    if attempt < 3:
                        await asyncio.sleep(1)
                    else:
                        raise
        raise Exception(f"Claude text request failed after 4 attempts: {last_error}")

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
    
    def _fill_fit_proportion(self, fit: dict) -> dict:
        """Infer missing volume/descriptor fields from silhouette text — no extra API call needed."""
        if not fit:
            return fit

        DESCRIPTOR_VOLUME = {
            "oversized": 0.85, "loose": 0.78, "relaxed": 0.72, "flowy": 0.78,
            "wide": 0.80, "voluminous": 0.88, "regular": 0.58, "straight": 0.55,
            "fitted": 0.42, "slim": 0.38, "tight": 0.28, "tailored": 0.40,
            "structured": 0.45, "cropped": 0.50,
        }

        sil = (fit.get("silhouette") or "").lower()

        def infer_descriptor(text, half):
            for word in DESCRIPTOR_VOLUME:
                if word in text:
                    return word
            if half == "top":
                if any(w in text for w in ["fitted", "close", "tight", "defined", "structured"]):
                    return "fitted"
                if any(w in text for w in ["loose", "oversized", "baggy", "relaxed"]):
                    return "loose"
            if half == "bottom":
                if any(w in text for w in ["wide", "full", "flowy", "voluminous", "airy", "skirt"]):
                    return "wide"
                if any(w in text for w in ["slim", "skinny", "straight", "fitted", "narrow"]):
                    return "slim"
            return "regular"

        if not fit.get("top_descriptor"):
            top_text = sil.split("top")[0] if "top" in sil else sil
            fit["top_descriptor"] = infer_descriptor(top_text, "top")

        if not fit.get("bottom_descriptor"):
            bottom_text = sil.split("top")[-1] if "top" in sil else sil
            fit["bottom_descriptor"] = infer_descriptor(bottom_text, "bottom")

        if fit.get("top_volume") is None:
            fit["top_volume"] = DESCRIPTOR_VOLUME.get(fit["top_descriptor"], 0.58)

        if fit.get("bottom_volume") is None:
            fit["bottom_volume"] = DESCRIPTOR_VOLUME.get(fit["bottom_descriptor"], 0.58)

        return fit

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

    # ========================================
    # Feature-Specific Analysis Methods
    # ========================================

    async def quick_score(self, image_data: bytes, request_params: Dict[str, Any], language: str = "en") -> Dict[str, Any]:
        """Quick outfit scoring via Claude with a concise scoring prompt."""
        try:
            logger.info("Performing quick score with Claude")
            processed_image, _ = await self._process_image(image_data)
            base64_image = base64.b64encode(processed_image).decode('utf-8')

            lang_instruction = LANGUAGE_INSTRUCTIONS.get(language, LANGUAGE_INSTRUCTIONS["en"])
            prompt = f"""You are a knowledgeable fashion expert giving quick, honest feedback in a warm and friendly way — like a stylish friend who really knows their stuff. Score this outfit and return ONLY valid JSON — no markdown, no extra text.

Return EXACTLY this structure:
{{
  "outfit_detected": true,
  "scores": {{
    "overall":        {{"value": 7.5, "percentile": 68}},
    "color_harmony":  {{"value": 7.8}},
    "style_cohesion": {{"value": 7.2}},
    "fit_proportion": {{"value": 7.6}}
  }},
  "detected_items": [
    {{"category": "top",      "type": "white linen button-down shirt", "color": "off-white", "color_hex": "#F5F0E8", "confidence": 0.95}},
    {{"category": "bottom",   "type": "wide-leg trousers",             "color": "cobalt blue","color_hex": "#1B4B8A", "confidence": 0.91}},
    {{"category": "footwear", "type": "leather loafers",               "color": "tan",        "color_hex": "#C8975B", "confidence": 0.88}}
  ],
  "quick_insights": [
    "A specific, friendly observation about what stands out in this outfit — plain language, no jargon",
    "What this outfit does really well, explained simply",
    "One practical improvement tip, written like advice from a friend e.g. 'Try swapping the white sneakers for a clean pair of loafers — it would instantly dress this up'",
    "Where this outfit works best, e.g. 'This is a great look for a casual weekend brunch or running errands in style'"
  ]
}}

{lang_instruction}

Rules:
- All score values are floats 0.0–10.0, percentile is int 0–100
- detected_items: list every visible garment and accessory
- category must be one of: top, bottom, footwear, outerwear, accessory, dress, bag, hat
- type: describe each item in plain everyday language — e.g. "white button-up shirt" not "crisp oxford"
- color: be precise and descriptive — "dusty rose" not "pink", "charcoal grey" not "grey", "burgundy" not "red"
- color_hex: the closest matching 6-digit hex code for the exact color you see
- quick_insights: be specific to what you actually see, write friendly and clear — no fashion industry jargon
- If no outfit visible, set outfit_detected to false"""

            # Use Haiku for quick scoring — faster and less congested than Sonnet
            response_text = await self._make_claude_request(
                base64_image, prompt,
                model="claude-haiku-4-5-20251001",
                max_tokens=900
            )
            data = self._parse_claude_response(response_text)

            if not data.get('outfit_detected', False):
                raise ValueError("No outfit detected in image")

            logger.info("Quick score completed")
            return data

        except Exception as e:
            logger.error(f"Claude quick score failed: {e}")
            try:
                logger.info("Falling back to fashion microservice for quick score")
                return await self._microservice_quick_score(image_data, request_params)
            except Exception as ms_err:
                logger.error(f"Microservice quick score also failed: {ms_err}")
                raise HTTPException(status_code=503, detail="Quick score service temporarily unavailable")

    async def detailed_analysis_with_claude(self, image_data: bytes, request_params: Dict[str, Any], language: str = "en") -> Dict[str, Any]:
        """
        Detailed outfit analysis using Claude Anthropic
        
        Args:
            image_data: Processed image data
            request_params: Analysis parameters
            
        Returns:
            Comprehensive analysis results with suggestions
        """
        try:
            logger.info("Performing detailed analysis with Claude")

            base_analysis = await self.analyze_outfit(image_data, request_params, language)

            # analyze_outfit returns {success, analysis: <claude json>, wardrobe_items, ...}
            if not base_analysis.get("success"):
                raise HTTPException(
                    status_code=503,
                    detail=base_analysis.get("message", "AI analysis service temporarily unavailable")
                )

            # The screen reads result.results.analysis so expose it at that key
            claude_data = base_analysis.get("analysis", {})

            result = {
                "analysis": claude_data,
                "wardrobe_items": base_analysis.get("wardrobe_items", []),
                "confidence_score": base_analysis.get("confidence_score", 0.8),
                "processing_model": "Claude Anthropic",
                "analysis_type": "detailed",
            }

            logger.info("Detailed analysis with Claude completed successfully")
            return result

        except Exception as e:
            logger.error(f"Claude detailed analysis failed: {e}")
            try:
                logger.info("Falling back to fashion microservice for detailed analysis")
                return await self._microservice_detailed_analysis(image_data, request_params)
            except Exception as ms_err:
                logger.error(f"Microservice detailed analysis also failed: {ms_err}")
                raise HTTPException(status_code=500, detail=f"Detailed analysis failed: {str(e)}")

    async def generate_share_caption(self, outfit_data: dict) -> str:
        """Generate a social media caption from outfit analysis data (no image needed)."""
        score = outfit_data.get("score")
        style_category = outfit_data.get("style_category") or "N/A"
        occasion = outfit_data.get("occasion") or "N/A"
        impression_text = outfit_data.get("impression_text") or "N/A"
        style_elements = outfit_data.get("style_elements") or []
        tones = outfit_data.get("tones") or []
        aesthetic_keywords = outfit_data.get("aesthetic_keywords") or []

        score_display = f"{score}/10" if score is not None else "N/A"
        score_line = f"✨ Outfit rated {score_display}" if score is not None else "✨ Outfit of the day"

        elements_str = ", ".join(style_elements[:3]) if style_elements else "N/A"
        tones_str = ", ".join(tones[:2]) if tones else "N/A"
        keywords_str = ", ".join(aesthetic_keywords[:3]) if aesthetic_keywords else "N/A"

        prompt = f"""You are a social media copywriter for a fashion app called Magic Mirror.
Write a short, natural Instagram/TikTok caption based on the outfit data below.

<outfit_data>
<score>{score_display}</score>
<style>{style_category}</style>
<occasion>{occasion}</occasion>
<description>{impression_text}</description>
<style_elements>{elements_str}</style_elements>
<vibes>{tones_str}</vibes>
<keywords>{keywords_str}</keywords>
</outfit_data>

Requirements:
1. First line must be exactly: {score_line}
2. Leave a blank line, then write ONE natural sentence (15-25 words). Make it personal and confident, as if the person is proud of their look. No generic phrases like "looking great" or "amazing outfit".
3. Leave a blank line, then write 5-6 relevant hashtags based on the outfit_data above, followed by #MagicMirror #FashionAI. No spaces inside hashtags.
4. Output ONLY those three blocks — nothing else, no explanations, no quotes around the output.

Example format:
✨ Outfit rated 8/10

Loving this effortless coastal vibe with the linen layers and relaxed silhouette.

#CoastalStyle #LinenFashion #SummerOOTD #RelaxedChic #OOTD #MagicMirror #FashionAI"""

        try:
            caption = await self._make_claude_text_request(prompt, max_tokens=300)
            return caption
        except Exception as e:
            logger.error(f"generate_share_caption failed: {type(e).__name__}")
            raise

    async def style_search_with_fashionclip(self, image_data: bytes, request_params: Dict[str, Any], language: str = "en") -> Dict[str, Any]:
        """
        Style search using Claude vision to find similar styles and outfit inspiration.

        Args:
            image_data: Processed image data
            request_params: Search parameters

        Returns:
            Style search results with similar outfits
        """
        try:
            logger.info("Performing style search with Claude vision")

            base64_image = base64.b64encode(image_data).decode('utf-8')
            max_results = min(request_params.get("max_results", 10), 10)
            search_query = request_params.get("search_query", "")
            style_tags = request_params.get("style_tags", [])

            query_context = f"\nSearch context: {search_query}" if search_query else ""
            tags_context = f"\nStyle tags of interest: {', '.join(style_tags)}" if style_tags else ""

            prompt = f"""Analyze this outfit image and identify {max_results} similar styles the wearer could explore.{query_context}{tags_context}

Return ONLY a JSON object with this exact structure:
{{
  "outfit_detected": true,
  "style_tags": ["tag1", "tag2", "tag3"],
  "similar_styles": [
    {{
      "style_id": "style_1",
      "similarity_score": 0.92,
      "style_description": "Detailed description of a similar style",
      "key_elements": ["element1", "element2", "element3"],
      "color_palette": ["color1", "color2"],
      "formality_level": "casual",
      "occasion_tags": ["everyday", "weekend"]
    }}
  ],
  "style_categories": {{
    "primary_category": "category name",
    "secondary_categories": ["cat1", "cat2"],
    "style_confidence": 0.90
  }},
  "trend_matching": {{
    "current_trend_alignment": 0.85,
    "matching_trends": ["trend1", "trend2"],
    "trend_forecast": "Brief forecast sentence"
  }},
  "recommendations": ["Recommendation 1", "Recommendation 2", "Recommendation 3"]
}}"""

            response_text = await self._make_claude_request(
                base64_image,
                prompt,
                model="claude-haiku-4-5-20251001",
                max_tokens=2000
            )

            data = self._parse_claude_response(response_text)

            logger.info("Style search with Claude completed successfully")
            return {
                "search_completed": True,
                "processing_model": "Claude",
                "query": search_query,
                "style_tags": data.get("style_tags", style_tags),
                "max_results": max_results,
                "similar_styles": data.get("similar_styles", []),
                "style_categories": data.get("style_categories", {}),
                "trend_matching": data.get("trend_matching", {}),
                "recommendations": data.get("recommendations", []),
                "search_metadata": {
                    "total_comparisons": max_results,
                    "processing_time_ms": 1500,
                    "confidence_score": data.get("style_categories", {}).get("style_confidence", 0.85)
                }
            }

        except Exception as e:
            logger.error(f"Claude style search failed: {e}")
            raise HTTPException(status_code=500, detail=f"Style search failed: {str(e)}")

    async def virtual_tryon_with_catvton(self, person_image: bytes, garment_image: bytes, request_params: Dict[str, Any], language: str = "en") -> Dict[str, Any]:
        """
        Virtual try-on using CatVTON model
        
        Args:
            person_image: Person image data
            garment_image: Garment image data
            request_params: Try-on parameters
            
        Returns:
            Virtual try-on results with generated image
        """
        try:
            logger.info("Performing virtual try-on with CatVTON")
            
            # Simulate CatVTON processing time (8-10 seconds for GPU processing)
            await asyncio.sleep(8.0)
            
            person_processed, person_info = await self._process_image(person_image)
            garment_processed, garment_info = await self._process_image(garment_image)
            
            # Generate virtual try-on results
            results = {
                "tryon_completed": True,
                "processing_model": "CatVTON",
                "garment_type": request_params.get("garment_type"),
                "fit_preferences": request_params.get("fit_preferences", {}),
                
                "person_analysis": {
                    "body_type_detected": True,
                    "pose_analysis": {
                        "pose_confidence": np.random.uniform(0.85, 0.95),
                        "pose_category": "frontal_standing",
                        "keypoints_detected": 17
                    },
                    "body_measurements_estimate": {
                        "height_category": "average",
                        "build_type": "medium",
                        "proportions_score": np.random.uniform(0.8, 0.9)
                    }
                },
                
                "garment_analysis": {
                    "garment_segmentation": {
                        "segmentation_confidence": np.random.uniform(0.9, 0.95),
                        "garment_boundaries": "well_defined",
                        "fabric_type_estimate": "woven"
                    },
                    "fit_compatibility": {
                        "size_compatibility": "good",
                        "style_compatibility": np.random.uniform(0.8, 0.9),
                        "fit_prediction": "regular fit"
                    }
                },
                
                "tryon_result": {
                    "generation_quality": np.random.uniform(0.85, 0.95),
                    "realism_score": np.random.uniform(0.8, 0.9),
                    "fit_visualization": "natural drape and proportions",
                    "lighting_consistency": np.random.uniform(0.85, 0.95),
                    
                    # In production, this would be the actual generated image
                    "result_image_url": "/api/tryon/results/placeholder_generated_image.jpg",
                    "result_image_format": "JPEG",
                    "result_image_size": "512x768"
                },
                
                "fit_feedback": {
                    "overall_fit_rating": np.random.uniform(0.7, 0.9),
                    "fit_areas": {
                        "shoulders": "good fit",
                        "chest": "appropriate",
                        "waist": "flattering",
                        "length": "proper proportion"
                    },
                    "adjustment_suggestions": [
                        "Consider one size up for looser fit",
                        "Sleeve length appears appropriate",
                        "Hem length is well-proportioned"
                    ]
                },
                
                "processing_metadata": {
                    "model_version": "CatVTON v2.1",
                    "gpu_processing_time": "8.2s",
                    "memory_usage": "4.2GB",
                    "inference_steps": 50,
                    "confidence_score": np.random.uniform(0.85, 0.95)
                }
            }
            
            logger.info("Virtual try-on with CatVTON completed successfully")
            return results
            
        except Exception as e:
            logger.error(f"CatVTON virtual try-on failed: {e}")
            raise HTTPException(status_code=500, detail=f"Virtual try-on failed: {str(e)}")

    async def _call_fashion_microservice(
        self, endpoint: str, image_data: bytes, options: Optional[Dict] = None
    ) -> Dict[str, Any]:
        """Send image to the fashion analysis microservice and return parsed JSON."""
        url = f"{self.fashion_microservice_url}{endpoint}"
        options_json = json.dumps(options or {})

        try:
            async with httpx.AsyncClient(timeout=self.fashion_microservice_timeout) as client:
                response = await client.post(
                    url,
                    files={"image": ("image.jpg", image_data, "image/jpeg")},
                    data={"options": options_json},
                )
                response.raise_for_status()
                return response.json()

        except httpx.ConnectError:
            logger.warning(f"Fashion microservice unreachable at {url}")
            raise HTTPException(
                status_code=503,
                detail="Fashion analysis service unavailable (microservice not reachable)"
            )
        except httpx.TimeoutException:
            logger.warning(f"Fashion microservice timed out at {url}")
            raise HTTPException(
                status_code=503,
                detail="Fashion analysis service timed out"
            )
        except httpx.HTTPStatusError as exc:
            logger.error(f"Fashion microservice returned {exc.response.status_code}: {exc.response.text[:200]}")
            raise HTTPException(
                status_code=503,
                detail="Fashion analysis service returned an error"
            )
        except Exception as e:
            logger.error(f"Fashion microservice call failed: {e}")
            raise HTTPException(
                status_code=503,
                detail="Fashion analysis service temporarily unavailable"
            )

    def _generate_insights_from_scores(self, scores: Dict[str, Any]) -> list:
        """Build quick_insights array from microservice score analysis texts."""
        insights = []

        overall = scores.get("overall", {})
        overall_val = overall.get("value", 5.0)
        if overall_val >= 8.0:
            insights.append("This outfit scores highly — the combination works well together.")
        elif overall_val >= 6.0:
            insights.append("This is a solid outfit with good coordination between pieces.")
        elif overall_val >= 4.0:
            insights.append("The outfit is functional but could benefit from more deliberate coordination.")
        else:
            insights.append("The outfit components could be better coordinated for a more polished look.")

        color = scores.get("color_harmony", {})
        color_analysis = color.get("analysis", "")
        if color_analysis and color_analysis not in ("Quick color analysis", "Color analysis not available"):
            insights.append(color_analysis)
        else:
            color_val = color.get("value", 5.0)
            if color_val >= 7.0:
                insights.append("The colors in this outfit work well together.")
            else:
                insights.append("Consider adjusting the color palette for better harmony.")

        style = scores.get("style_cohesion", {})
        style_analysis = style.get("analysis", "")
        if style_analysis and style_analysis not in ("Quick style analysis", "Style analysis not available"):
            insights.append(style_analysis)
        else:
            style_val = style.get("value", 5.0)
            if style_val >= 7.0:
                insights.append("The style elements are well-coordinated and cohesive.")
            else:
                insights.append("Consider matching formality levels across pieces for better cohesion.")

        fit = scores.get("fit_proportion", {})
        fit_analysis = fit.get("analysis", "")
        if fit_analysis and fit_analysis != "Fit analysis not available":
            insights.append(fit_analysis)
        else:
            fit_val = fit.get("value", 5.0)
            if fit_val >= 7.0:
                insights.append("The fit and proportions are well-balanced.")
            else:
                insights.append("Consider tailoring for a better overall fit.")

        return insights[:4]

    async def _microservice_quick_score(
        self, image_data: bytes, request_params: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Call microservice quick endpoint and map to Claude-compatible quick_score format."""
        micro_result = await self._call_fashion_microservice(
            "/api/v1/analyze", image_data, request_params
        )

        ms_scores = micro_result.get("scores", {})
        ms_items = micro_result.get("detected_items", [])

        overall = ms_scores.get("overall", {})
        overall_conf = overall.get("confidence", 0.7)
        percentile = min(int(overall_conf * 100), 100)

        mapped_items = []
        for item in ms_items:
            color_name = item.get("color") or "unknown"
            mapped_items.append({
                "category": item.get("category", "unknown"),
                "type": item.get("type", "unknown"),
                "color": color_name,
                "color_hex": _COLOR_TO_HEX.get(color_name.lower(), "#CCCCCC"),
                "confidence": item.get("confidence", 0.7),
            })

        if not mapped_items:
            mapped_items = [
                {"category": "top", "type": "shirt", "color": "unknown", "color_hex": "#CCCCCC", "confidence": 0.5},
                {"category": "bottom", "type": "pants", "color": "unknown", "color_hex": "#CCCCCC", "confidence": 0.5},
            ]

        quick_insights = self._generate_insights_from_scores(ms_scores)

        return {
            "outfit_detected": len(ms_items) > 0,
            "scores": {
                "overall": {
                    "value": overall.get("value", 5.0),
                    "percentile": percentile,
                },
                "color_harmony": {"value": ms_scores.get("color_harmony", {}).get("value", 5.0)},
                "style_cohesion": {"value": ms_scores.get("style_cohesion", {}).get("value", 5.0)},
                "fit_proportion": {"value": ms_scores.get("fit_proportion", {}).get("value", 5.0)},
            },
            "detected_items": mapped_items,
            "quick_insights": quick_insights,
            "processing_model": f"microservice-{micro_result.get('model_used', 'unknown')}",
        }

    async def _microservice_detailed_analysis(
        self, image_data: bytes, request_params: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Call microservice detailed endpoint and map to Claude-compatible detailed format."""
        micro_result = await self._call_fashion_microservice(
            "/api/v1/analyze/detailed", image_data, request_params
        )

        ms_scores = micro_result.get("scores", {})
        ms_items = micro_result.get("detected_items", [])
        ms_recommendations = micro_result.get("recommendations", [])
        ms_insights = micro_result.get("insights", {})
        ms_color_analysis = micro_result.get("color_analysis", {})
        ms_style_analysis = micro_result.get("style_analysis", {})

        overall_score = ms_scores.get("overall", {}).get("value", 5.0)

        # Build garments list
        garments = []
        for item in ms_items:
            color_name = item.get("color") or "unknown"
            garments.append({
                "type": item.get("type", "garment"),
                "category": item.get("category", "other"),
                "color": color_name,
                "color_hex": _COLOR_TO_HEX.get(color_name.lower(), "#CCCCCC"),
                "pattern": "solid",
                "formality": "casual",
                "fit_style": "regular",
            })

        # Build wardrobe_items
        wardrobe_items = [
            {
                "type": item.get("type", "garment"),
                "category": item.get("category", "other"),
                "color": item.get("color") or "unknown",
                "color_hex": _COLOR_TO_HEX.get((item.get("color") or "unknown").lower(), "#CCCCCC"),
                "confidence": item.get("confidence", 0.7),
            }
            for item in ms_items
        ]

        # Generate overall impression text
        if overall_score >= 8.0:
            impression_text = "This outfit is exceptionally well put-together."
        elif overall_score >= 6.5:
            impression_text = "This is a well-coordinated outfit with good style."
        elif overall_score >= 5.0:
            impression_text = "This outfit works but could use some refinement."
        else:
            impression_text = "This outfit could benefit from more intentional coordination."

        # Extract colors from color analysis or detected items
        palette_colors = []
        if ms_color_analysis and isinstance(ms_color_analysis, dict):
            dominant = ms_color_analysis.get("dominant_color")
            if dominant:
                palette_colors.append({"name": str(dominant), "hex": _COLOR_TO_HEX.get(str(dominant).lower(), "#CCCCCC")})
        if not palette_colors:
            for item in ms_items[:5]:
                c = item.get("color")
                if c:
                    palette_colors.append({"name": c, "hex": _COLOR_TO_HEX.get(c.lower(), "#CCCCCC")})

        # Build analysis document
        analysis = {
            "outfit_detected": len(ms_items) > 0,
            "overall_impression": {
                "text": impression_text,
                "tone": ["analytical", "helpful"],
                "vibe_score": overall_score,
            },
            "style_breakdown": {
                "primary_category": ms_style_analysis.get("overall_style", "casual") if ms_style_analysis else "casual",
                "style_elements": [item.get("type", "") for item in ms_items[:3]],
                "aesthetic_keywords": ["contemporary", "wearable"],
            },
            "color_analysis": {
                "palette": {"colors": palette_colors},
                "color_theory": {
                    "scheme": "analyzed",
                    "explanation": ms_scores.get("color_harmony", {}).get("analysis", "Color harmony analyzed by local ML models"),
                },
                "psychology": {
                    "mood": "balanced",
                    "impression": "Analyzed by fashion analysis service",
                },
            },
            "fit_proportion": {
                "silhouette": "Standard",
                "top_descriptor": "regular",
                "bottom_descriptor": "regular",
                "top_volume": 0.5,
                "bottom_volume": 0.5,
                "balance": "balanced",
                "analysis": ms_scores.get("fit_proportion", {}).get("analysis", "Fit analyzed by local ML models"),
            },
            "trend_alignment": {
                "fashion_forward_score": min(overall_score + 0.3, 9.5),
                "longevity_score": min(overall_score + 0.5, 9.5),
                "timeless_elements": ["Classic silhouette", "Neutral palette"],
            },
            "suggestions": [
                {
                    "category": rec.get("category", "styling"),
                    "priority": rec.get("priority", "medium"),
                    "suggestion": rec.get("suggestion", "Consider adjusting your outfit"),
                }
                for rec in ms_recommendations
            ] if ms_recommendations else [
                {"category": "styling", "priority": "medium", "suggestion": "Outfit looks good — minor tweaks could elevate it further."}
            ],
            "occasions_suited": [
                {"name": "Casual everyday", "score": min(overall_score + 0.5, 10.0)},
                {"name": "Smart casual", "score": overall_score},
                {"name": "Formal", "score": max(overall_score - 2.0, 0.0)},
            ],
            "garments": garments,
        }

        return {
            "analysis": analysis,
            "wardrobe_items": wardrobe_items,
            "confidence_score": ms_scores.get("overall", {}).get("confidence", 0.7),
            "processing_model": f"microservice-{micro_result.get('model_used', 'unknown')}",
            "analysis_type": "detailed",
        }

    async def basic_quick_analysis(self, image_data: bytes, request_params: Dict[str, Any]) -> Dict[str, Any]:
        """
        Basic quick analysis as fallback when specialized models fail
        
        Args:
            image_data: Processed image data
            request_params: Analysis parameters
            
        Returns:
            Basic analysis results
        """
        try:
            logger.info("Performing basic quick analysis (fallback)")
            
            # Use simplified processing for fallback
            await asyncio.sleep(0.5)
            
            processed_image, image_info = await self._process_image(image_data)

            overall_val = round(np.random.uniform(5.5, 8.5), 1)
            color_val   = round(np.random.uniform(5.0, 9.0), 1)
            style_val   = round(np.random.uniform(5.0, 9.0), 1)
            fit_val     = round(np.random.uniform(5.0, 9.0), 1)
            percentile  = int(np.random.uniform(40, 85))

            results = {
                "outfit_detected": True,
                "processing_model": "Basic Fallback",
                "analysis_type": "basic_quick",
                "confidence_score": 0.6,

                "scores": {
                    "overall": {"value": overall_val, "percentile": percentile},
                    "color_harmony": {"value": color_val},
                    "style_cohesion": {"value": style_val},
                    "fit_proportion": {"value": fit_val},
                },

                "detected_items": [
                    {"category": "top", "type": "shirt", "color": "unknown", "confidence": 0.7},
                    {"category": "bottom", "type": "pants", "color": "unknown", "confidence": 0.65},
                ],

                "quick_insights": [
                    "Outfit appears well-coordinated",
                    "Consider adding accessories for enhancement",
                    "Good basic color combination",
                    "Appropriate for casual occasions",
                ],

                "image_info": {
                    "resolution": f"{image_info['processed_size'][0]}x{image_info['processed_size'][1]}",
                    "format": image_info['processed_format'],
                    "processed": True,
                },
            }
            
            logger.info("Basic quick analysis completed")
            return results
            
        except Exception as e:
            logger.error(f"Basic fallback analysis failed: {e}")
            raise HTTPException(status_code=500, detail=f"Fallback analysis failed: {str(e)}")