"""
Fashion Insights and Trends endpoints
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from typing import Dict, Any, List
from datetime import datetime

from app.core.database import get_db
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.outfit import Outfit

router = APIRouter()
logger = logging.getLogger(__name__)


def get_current_season() -> str:
    month = datetime.now().month
    if month in [3, 4, 5]:
        return 'spring'
    elif month in [6, 7, 8]:
        return 'summer'
    elif month in [9, 10, 11]:
        return 'autumn'
    else:
        return 'winter'


def get_seasonal_trends_dynamic() -> List[Dict[str, Any]]:
    current_season = get_current_season()
    current_year = datetime.now().year
    
    seasonal_data = {
        'spring': {
            'trends': [
                {
                    'id': f'spring-{current_year}-pastels',
                    'title': f'Spring {current_year}: Soft Pastels',
                    'description': 'Embrace soft lavender, mint green, and peachy pink for a fresh spring look',
                    'category': 'seasonal',
                    'season': 'spring',
                    'confidence': 92,
                    'tips': ['Pair pastel tops with neutral bottoms', 'Mix different pastel shades', 'Add white accessories'],
                    'trending_score': 95,
                    'source': 'seasonal_analysis'
                },
                {
                    'id': f'spring-{current_year}-florals',
                    'title': f'Spring {current_year}: Modern Florals',
                    'description': 'Contemporary floral patterns with bold colors',
                    'category': 'seasonal',
                    'season': 'spring',
                    'confidence': 88,
                    'tips': ['Choose oversized floral prints', 'Pair with solid basics'],
                    'trending_score': 89,
                    'source': 'seasonal_analysis'
                }
            ]
        },
        'summer': {
            'trends': [
                {
                    'id': f'summer-{current_year}-vibrant',
                    'title': f'Summer {current_year}: Bold & Vibrant',
                    'description': 'Make a statement with electric blues, sunset oranges, and fuchsia pinks',
                    'category': 'seasonal',
                    'season': 'summer',
                    'confidence': 94,
                    'tips': ['Use one bold color as focal point', 'Balance with neutrals'],
                    'trending_score': 96,
                    'source': 'seasonal_analysis'
                }
            ]
        },
        'autumn': {
            'trends': [
                {
                    'id': f'autumn-{current_year}-earth',
                    'title': f'Autumn {current_year}: Rich Earth Tones',
                    'description': 'Warm browns, deep oranges, and golden yellows',
                    'category': 'seasonal',
                    'season': 'autumn',
                    'confidence': 93,
                    'tips': ['Layer different textures', 'Add metallic accessories'],
                    'trending_score': 94,
                    'source': 'seasonal_analysis'
                }
            ]
        },
        'winter': {
            'trends': [
                {
                    'id': f'winter-{current_year}-jewel',
                    'title': f'Winter {current_year}: Jewel Tones',
                    'description': 'Deep emerald, sapphire blue, and rich burgundy',
                    'category': 'seasonal',
                    'season': 'winter',
                    'confidence': 95,
                    'tips': ['Use jewel tones as statement pieces', 'Pair with black or charcoal'],
                    'trending_score': 97,
                    'source': 'seasonal_analysis'
                }
            ]
        }
    }
    return seasonal_data.get(current_season, seasonal_data['spring'])['trends']


def get_style_tips_dynamic() -> List[Dict[str, Any]]:
    day_of_year = datetime.now().timetuple().tm_yday
    all_tips = [
        {
            'id': 'pattern-mixing-master',
            'title': 'Master the Art of Pattern Mixing',
            'description': 'Learn to combine stripes, florals, and geometric prints',
            'category': 'styling',
            'difficulty': 'intermediate',
            'confidence': 90,
            'tips': ['Start with same color family', 'Vary the scale', 'Use solids as buffers'],
            'trending_score': 88,
            'source': 'styling_expert'
        },
        {
            'id': 'color-coordination',
            'title': 'Color Coordination Made Easy',
            'description': 'Discover color combinations that always work',
            'category': 'styling',
            'difficulty': 'beginner',
            'confidence': 95,
            'tips': ['Use 60-30-10 rule', 'Complementary colors create contrast', 'Monochromatic is foolproof'],
            'trending_score': 94,
            'source': 'styling_expert'
        },
        {
            'id': 'accessory-elevation',
            'title': 'Elevate with Accessories',
            'description': 'Transform basic outfits with strategic accessories',
            'category': 'styling',
            'difficulty': 'beginner',
            'confidence': 93,
            'tips': ['Layer delicate necklaces', 'Add statement belt', 'Use scarves creatively'],
            'trending_score': 91,
            'source': 'styling_expert'
        }
    ]
    selected_indices = [day_of_year % len(all_tips), (day_of_year + 1) % len(all_tips)]
    return [all_tips[i] for i in selected_indices]


def get_color_psychology_insights() -> List[Dict[str, Any]]:
    day_of_week = datetime.now().strftime('%A')
    insights = {
        'Monday': {'id': 'power-monday', 'title': 'Colors That Command Attention', 'description': 'Start your week strong', 'category': 'psychology', 'mood': 'confident', 'confidence': 92, 'insights': ['Navy blue conveys trust', 'Deep red suggests passion', 'Emerald green represents growth'], 'trending_score': 90, 'source': 'color_psychology'},
        'Tuesday': {'id': 'creative-tuesday', 'title': 'Colors for Creative Energy', 'description': 'Boost creativity', 'category': 'psychology', 'mood': 'creative', 'confidence': 88, 'insights': ['Yellow stimulates optimism', 'Orange combines energy', 'Purple enhances imagination'], 'trending_score': 85, 'source': 'color_psychology'},
        'Wednesday': {'id': 'balance-wednesday', 'title': 'Colors for Midweek Balance', 'description': 'Find your center', 'category': 'psychology', 'mood': 'balanced', 'confidence': 89, 'insights': ['Soft blue promotes calm', 'Green creates harmony', 'Lavender brings peace'], 'trending_score': 86, 'source': 'color_psychology'},
        'Thursday': {'id': 'social-thursday', 'title': 'Colors for Social Connection', 'description': 'Enhance social presence', 'category': 'psychology', 'mood': 'social', 'confidence': 87, 'insights': ['Warm pink conveys kindness', 'Coral suggests friendliness', 'Soft peach creates warmth'], 'trending_score': 84, 'source': 'color_psychology'},
        'Friday': {'id': 'celebration-friday', 'title': 'Colors for Celebration', 'description': 'Express joy', 'category': 'psychology', 'mood': 'celebratory', 'confidence': 91, 'insights': ['Gold represents success', 'Magenta shows confidence', 'Bright red conveys energy'], 'trending_score': 88, 'source': 'color_psychology'},
        'Saturday': {'id': 'relaxation-saturday', 'title': 'Colors for Weekend Relaxation', 'description': 'Unwind', 'category': 'psychology', 'mood': 'relaxed', 'confidence': 90, 'insights': ['Soft white creates purity', 'Light blue promotes peace', 'Sage green connects with nature'], 'trending_score': 87, 'source': 'color_psychology'},
        'Sunday': {'id': 'renewal-sunday', 'title': 'Colors for Self-Renewal', 'description': 'Prepare for the week', 'category': 'psychology', 'mood': 'renewed', 'confidence': 89, 'insights': ['Fresh green symbolizes growth', 'Sky blue brings clarity', 'Soft yellow promotes optimism'], 'trending_score': 86, 'source': 'color_psychology'}
    }
    return [insights.get(day_of_week, insights['Monday'])]


async def fetch_trending_insights() -> List[Dict[str, Any]]:
    current_year = datetime.now().year
    return [
        {
            'id': f'trend-{current_year}-oversized-blazers',
            'title': 'Trending Now: Oversized Blazers',
            'description': 'The power piece for every occasion',
            'category': 'trending',
            'confidence': 94,
            'source': 'trend_analysis',
            'trending_score': 96,
            'tips': ['Roll sleeves for casual look', 'Belt at waist for structure', 'Layer over fitted pieces'],
            'related_keywords': ['power dressing', 'workwear', 'tailoring']
        },
        {
            'id': f'trend-{current_year}-sustainable',
            'title': f'{current_year} Focus: Sustainable Fashion',
            'description': 'Eco-conscious choices are stylish',
            'category': 'trending',
            'confidence': 91,
            'source': 'trend_analysis',
            'trending_score': 93,
            'tips': ['Invest in timeless pieces', 'Shop eco-friendly brands', 'Try clothing rental'],
            'related_keywords': ['eco-friendly', 'ethical', 'slow fashion']
        },
        {
            'id': f'trend-{current_year}-athleisure',
            'title': 'Athleisure Evolution',
            'description': 'Activewear meets sophistication',
            'category': 'trending',
            'confidence': 90,
            'source': 'trend_analysis',
            'trending_score': 91,
            'tips': ['Pair bike shorts with blazers', 'Mix technical with luxury', 'Choose monochromatic sets'],
            'related_keywords': ['activewear', 'comfort', 'versatile']
        }
    ]


async def get_personalized_insights(db: AsyncSession, user: User) -> List[Dict[str, Any]]:
    insights = []
    result = await db.execute(select(Outfit).where(Outfit.user_id == user.id).order_by(desc(Outfit.created_at)).limit(50))
    outfits = result.scalars().all()
    
    if not outfits:
        return insights
    
    color_counts = {}
    for outfit in outfits:
        if hasattr(outfit, 'dominant_colors') and outfit.dominant_colors:
            for color in outfit.dominant_colors:
                color_name = color.get('name', 'unknown') if isinstance(color, dict) else str(color)
                color_counts[color_name] = color_counts.get(color_name, 0) + 1
    
    if color_counts:
        sorted_colors = sorted(color_counts.items(), key=lambda x: x[1], reverse=True)
        dominant_color = sorted_colors[0][0]
        insights.append({
            'id': f'personal-colors-{user.id}',
            'title': 'Your Color Signature',
            'description': f'You gravitate towards {dominant_color} tones',
            'category': 'personal',
            'confidence': min(95, int((sorted_colors[0][1] / len(outfits)) * 100 + 50)),
            'recommendations': ['Experiment with complementary colors', 'Try monochromatic styling'],
            'trending_score': 85,
            'source': 'user_analysis'
        })
    
    return insights


@router.get("/fashion-insights", summary="Get fashion insights")
async def get_fashion_insights(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    include_personal: bool = Query(True)
):
    try:
        insights = []
        insights.extend(get_seasonal_trends_dynamic())
        insights.extend(get_style_tips_dynamic())
        insights.extend(get_color_psychology_insights())
        insights.extend(await fetch_trending_insights())
        
        if include_personal:
            try:
                personal = await get_personalized_insights(db, current_user)
                insights.extend(personal)
            except Exception as e:
                logger.warning("Personal insights error for user %s: %s", current_user.id, e)
        
        return {"success": True, "insights": insights[:8], "generated_at": datetime.now().isoformat(), "season": get_current_season()}
    except Exception as e:
        logger.exception("Failed to retrieve fashion insights for user %s: %s", current_user.id, e)
        raise HTTPException(status_code=500, detail="Failed to retrieve fashion insights. Please try again.")


@router.get("/fashion-insights/public", summary="Get public insights")
async def get_public_insights():
    try:
        insights = []
        insights.extend(get_seasonal_trends_dynamic())
        insights.extend(get_style_tips_dynamic())
        insights.extend(get_color_psychology_insights())
        insights.extend(await fetch_trending_insights())
        return {"success": True, "insights": insights[:6], "generated_at": datetime.now().isoformat(), "season": get_current_season()}
    except Exception as e:
        logger.exception("Failed to retrieve public fashion insights: %s", e)
        raise HTTPException(status_code=500, detail="Failed to retrieve fashion insights. Please try again.")
