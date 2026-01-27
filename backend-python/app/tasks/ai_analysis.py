"""
AI analysis background tasks
"""

import asyncio
import logging
from typing import Dict, Any, Optional
from celery import current_task
from sqlalchemy import select

from app.core.celery import celery_app
from app.core.database import async_session_factory
from app.models.outfit import Outfit
from app.models.wardrobe_item import WardrobeItem
from app.services.ai_analysis_service import AIAnalysisService
from app.services.image_service import ImageService

logger = logging.getLogger(__name__)


@celery_app.task(bind=True, name="ai_analysis.analyze_outfit_async")
def analyze_outfit_async(self, outfit_id: int, user_preferences: Optional[Dict] = None):
    """
    Analyze outfit in background task
    
    Args:
        outfit_id: ID of the outfit to analyze
        user_preferences: Optional user style preferences
    """
    try:
        # Update task status
        self.update_state(
            state="PROGRESS",
            meta={"current": 0, "total": 100, "status": "Starting analysis..."}
        )
        
        # Run async analysis
        result = asyncio.run(
            _process_outfit_analysis(self, outfit_id, user_preferences)
        )
        
        return {
            "status": "completed",
            "result": result,
            "outfit_id": outfit_id
        }
        
    except Exception as exc:
        logger.error(f"Outfit analysis failed for outfit {outfit_id}: {str(exc)}", exc_info=True)
        self.update_state(
            state="FAILURE",
            meta={
                "current": 100,
                "total": 100,
                "status": f"Analysis failed: {str(exc)}"
            }
        )
        raise


async def _process_outfit_analysis(task, outfit_id: int, user_preferences: Optional[Dict] = None) -> Dict[str, Any]:
    """Process outfit analysis asynchronously"""
    
    async with async_session_factory() as db:
        # Get outfit record
        task.update_state(
            state="PROGRESS",
            meta={"current": 10, "total": 100, "status": "Loading outfit data..."}
        )
        
        stmt = select(Outfit).where(Outfit.id == outfit_id)
        result = await db.execute(stmt)
        outfit = result.scalar_one_or_none()
        
        if not outfit:
            raise ValueError(f"Outfit {outfit_id} not found")
        
        # Update outfit status
        outfit.ai_processing_status = "processing"
        await db.commit()
        
        # Load image
        task.update_state(
            state="PROGRESS",
            meta={"current": 20, "total": 100, "status": "Loading image..."}
        )
        
        image_service = ImageService()
        image_data = await image_service.get_image(outfit.image_path)
        
        if not image_data:
            raise ValueError(f"Image not found: {outfit.image_path}")
        
        # Perform AI analysis
        task.update_state(
            state="PROGRESS",
            meta={"current": 40, "total": 100, "status": "Analyzing with AI..."}
        )
        
        ai_service = AIAnalysisService()
        analysis_result = await ai_service.analyze_outfit(image_data, user_preferences)
        
        if not analysis_result['success']:
            raise ValueError(f"AI analysis failed: {analysis_result.get('message', 'Unknown error')}")
        
        # Update outfit with results
        task.update_state(
            state="PROGRESS",
            meta={"current": 70, "total": 100, "status": "Saving results..."}
        )
        
        outfit.insights = analysis_result['analysis'].get('insights', {})
        outfit.suggestions = analysis_result['analysis'].get('suggestions', [])
        outfit.analysis_confidence = analysis_result['confidence_score']
        outfit.ai_processing_status = 'completed'
        
        # Save wardrobe items (convert from Pydantic schema to database fields)
        for item_data in analysis_result['wardrobe_items']:
            wardrobe_item = WardrobeItem(
                user_id=outfit.user_id,
                outfit_id=outfit.id,
                item_type=item_data['type'],  # Pydantic: type -> DB: item_type
                item_category=item_data['category'],  # Pydantic: category -> DB: item_category
                primary_color=item_data['color'],  # Pydantic: color -> DB: primary_color
                primary_color_hex=item_data.get('color_hex'),  # Pydantic: color_hex -> DB: primary_color_hex
                pattern=item_data.get('pattern', 'solid'),
                material=item_data.get('material_estimate'),  # Pydantic: material_estimate -> DB: material
                formality_level=item_data.get('formality', 'casual'),  # Pydantic: formality -> DB: formality_level
                fit_style=item_data.get('fit_style', 'regular'),
                ai_attributes={'confidence': item_data.get('confidence', 0.8)}  # Pydantic: confidence -> DB: ai_attributes
            )
            db.add(wardrobe_item)
        
        await db.commit()
        
        task.update_state(
            state="PROGRESS",
            meta={"current": 100, "total": 100, "status": "Analysis completed!"}
        )
        
        logger.info(f"Successfully completed analysis for outfit {outfit_id}")
        
        return {
            "analysis": analysis_result['analysis'],
            "confidence_score": analysis_result['confidence_score'],
            "wardrobe_items": analysis_result['wardrobe_items']
        }


@celery_app.task(name="ai_analysis.batch_analyze_outfits")
def batch_analyze_outfits(outfit_ids: list, user_preferences: Optional[Dict] = None):
    """
    Batch analyze multiple outfits
    
    Args:
        outfit_ids: List of outfit IDs to analyze
        user_preferences: Optional user style preferences
    """
    results = []
    
    for outfit_id in outfit_ids:
        try:
            result = analyze_outfit_async.delay(outfit_id, user_preferences)
            results.append({
                "outfit_id": outfit_id,
                "task_id": result.id,
                "status": "queued"
            })
        except Exception as e:
            logger.error(f"Failed to queue analysis for outfit {outfit_id}: {str(e)}")
            results.append({
                "outfit_id": outfit_id,
                "task_id": None,
                "status": "failed",
                "error": str(e)
            })
    
    return {
        "batch_id": current_task.request.id,
        "total_outfits": len(outfit_ids),
        "queued_count": len([r for r in results if r["status"] == "queued"]),
        "results": results
    }


@celery_app.task(name="ai_analysis.reanalyze_failed_outfits")
def reanalyze_failed_outfits():
    """
    Find and reanalyze failed outfit analyses
    """
    async def _reanalyze():
        async with async_session_factory() as db:
            # Find outfits with failed analysis
            stmt = select(Outfit).where(Outfit.ai_processing_status == "failed")
            result = await db.execute(stmt)
            failed_outfits = result.scalars().all()
            
            requeued_count = 0
            
            for outfit in failed_outfits:
                try:
                    # Reset status and requeue
                    outfit.ai_processing_status = "pending"
                    await db.commit()
                    
                    # Queue for analysis
                    analyze_outfit_async.delay(outfit.id)
                    requeued_count += 1
                    
                    logger.info(f"Requeued failed outfit {outfit.id} for analysis")
                    
                except Exception as e:
                    logger.error(f"Failed to requeue outfit {outfit.id}: {str(e)}")
            
            return {
                "total_failed": len(failed_outfits),
                "requeued_count": requeued_count
            }
    
    return asyncio.run(_reanalyze())


@celery_app.task(name="ai_analysis.generate_style_insights")
def generate_style_insights(user_id: int):
    """
    Generate personalized style insights for a user based on their wardrobe
    
    Args:
        user_id: User ID to generate insights for
    """
    async def _generate_insights():
        async with async_session_factory() as db:
            # Get user's wardrobe items
            stmt = select(WardrobeItem).where(WardrobeItem.user_id == user_id)
            result = await db.execute(stmt)
            items = result.scalars().all()
            
            if not items:
                return {"error": "No wardrobe items found"}
            
            # Analyze wardrobe patterns
            insights = {
                "total_items": len(items),
                "dominant_colors": _analyze_color_patterns(items),
                "style_categories": _analyze_style_patterns(items),
                "formality_distribution": _analyze_formality_patterns(items),
                "wardrobe_gaps": _identify_wardrobe_gaps(items),
                "style_recommendations": _generate_style_recommendations(items)
            }
            
            return insights
    
    return asyncio.run(_generate_insights())


def _analyze_color_patterns(items: list) -> Dict[str, Any]:
    """Analyze color patterns in wardrobe"""
    color_counts = {}
    for item in items:
        color = item.primary_color or "unknown"
        color_counts[color] = color_counts.get(color, 0) + 1
    
    total_items = len(items)
    sorted_colors = sorted(color_counts.items(), key=lambda x: x[1], reverse=True)
    
    return {
        "most_common": sorted_colors[:5],
        "color_diversity": len(color_counts) / total_items if total_items > 0 else 0,
        "total_colors": len(color_counts)
    }


def _analyze_style_patterns(items: list) -> Dict[str, Any]:
    """Analyze style category patterns"""
    category_counts = {}
    for item in items:
        category = item.item_category or "unknown"
        category_counts[category] = category_counts.get(category, 0) + 1
    
    return dict(sorted(category_counts.items(), key=lambda x: x[1], reverse=True))


def _analyze_formality_patterns(items: list) -> Dict[str, Any]:
    """Analyze formality distribution"""
    formality_counts = {}
    for item in items:
        formality = item.formality_level or "casual"
        formality_counts[formality] = formality_counts.get(formality, 0) + 1
    
    total = len(items)
    return {
        level: {
            "count": count,
            "percentage": round((count / total) * 100, 1) if total > 0 else 0
        }
        for level, count in formality_counts.items()
    }


def _identify_wardrobe_gaps(items: list) -> list:
    """Identify potential gaps in wardrobe"""
    categories = {item.item_category for item in items}
    formality_levels = {item.formality_level for item in items}
    
    gaps = []
    
    # Essential categories
    essential_categories = ["tops", "bottoms", "outerwear", "shoes"]
    missing_categories = set(essential_categories) - categories
    
    for category in missing_categories:
        gaps.append(f"Missing essential {category}")
    
    # Formality gaps
    if "formal" not in formality_levels:
        gaps.append("Consider adding formal wear options")
    
    if "business" not in formality_levels:
        gaps.append("Consider adding business appropriate items")
    
    return gaps


def _generate_style_recommendations(items: list) -> list:
    """Generate style recommendations based on wardrobe analysis"""
    recommendations = []
    
    # Color recommendations
    colors = [item.primary_color for item in items if item.primary_color]
    if len(set(colors)) < 5:
        recommendations.append("Try incorporating more color variety into your wardrobe")
    
    # Pattern recommendations
    patterns = [item.pattern for item in items if item.pattern != "solid"]
    if len(patterns) < len(items) * 0.3:
        recommendations.append("Consider adding some patterned pieces for visual interest")
    
    # Category balance
    categories = {}
    for item in items:
        cat = item.item_category or "unknown"
        categories[cat] = categories.get(cat, 0) + 1
    
    if categories.get("tops", 0) > categories.get("bottoms", 0) * 2:
        recommendations.append("Consider adding more bottom options to balance your wardrobe")
    
    return recommendations