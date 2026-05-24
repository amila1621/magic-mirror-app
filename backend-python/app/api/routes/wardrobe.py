"""
Wardrobe management endpoints
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, desc, and_, or_
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta

from app.core.database import get_db
from app.core.limiter import limiter
from app.api.dependencies.auth import get_current_user
from app.models.user import User
from app.models.wardrobe_item import WardrobeItem
from app.models.outfit import Outfit
from app.schemas.wardrobe import (
    WardrobeItemResponse,
    WardrobeItemUpdate,
    WardrobeItemListResponse,
    WardrobeStatsResponse,
    WardrobeFilterRequest
)

router = APIRouter()


@router.get(
    "/",
    response_model=WardrobeItemListResponse,
    summary="Get user's wardrobe items",
    description="Get paginated list of user's wardrobe items with filtering options"
)
async def get_wardrobe_items(
    page: int = Query(1, ge=1, description="Page number"),
    per_page: int = Query(20, ge=1, le=100, description="Items per page"),
    category: Optional[str] = Query(None, description="Filter by item category"),
    item_type: Optional[str] = Query(None, description="Filter by item type"),
    color: Optional[str] = Query(None, description="Filter by primary color"),
    formality_level: Optional[str] = Query(None, description="Filter by formality level"),
    season: Optional[str] = Query(None, description="Filter by season"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's wardrobe items with filtering and pagination"""
    
    # Build base query
    stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id)
    
    # Apply filters
    if category:
        stmt = stmt.where(WardrobeItem.item_category == category)
    if item_type:
        stmt = stmt.where(WardrobeItem.item_type == item_type)
    if color:
        stmt = stmt.where(WardrobeItem.primary_color.ilike(f"%{color}%"))
    if formality_level:
        stmt = stmt.where(WardrobeItem.formality_level == formality_level)
    if season:
        stmt = stmt.where(WardrobeItem.season.ilike(f"%{season}%"))
    
    # Fetch ALL matching items ordered by creation date (most recent first).
    # We must do this in one query — executing the same statement twice exhausts
    # the async cursor and the second call returns an empty result set.
    stmt = stmt.order_by(desc(WardrobeItem.created_at))
    result = await db.execute(stmt)
    items = list(result.scalars().all())

    # Deduplicate: same physical garment = same category + base type (last word) +
    # base color (first word).  Keep the record with the highest wear_count.
    seen: dict = {}
    for item in items:
        base_t = (item.item_type or '').lower().split()
        base_t = base_t[-1] if base_t else 'unknown'
        base_c = (item.primary_color or '').lower().split()
        base_c = base_c[0] if base_c else 'unknown'
        key = (item.item_category or '', base_t, base_c)
        if key not in seen or (item.wear_count or 0) > (seen[key].wear_count or 0):
            seen[key] = item
    items = list(seen.values())

    # Post-dedup count is the authoritative total
    total = len(items)

    # Manual pagination over the deduplicated list
    offset = (page - 1) * per_page
    items = items[offset: offset + per_page]

    return WardrobeItemListResponse(
        items=[WardrobeItemResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        per_page=per_page,
        has_next=total > page * per_page
    )


@router.get(
    "/search",
    response_model=WardrobeItemListResponse,
    summary="Search wardrobe items",
    description="Search wardrobe items by text query across multiple fields"
)
async def search_wardrobe_items(
    q: str = Query(..., min_length=1, description="Search query"),
    page: int = Query(1, ge=1, description="Page number"),
    per_page: int = Query(20, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Search wardrobe items by text query"""
    
    # Build search query
    search_term = f"%{q.lower()}%"
    stmt = select(WardrobeItem).where(
        and_(
            WardrobeItem.user_id == current_user.id,
            or_(
                WardrobeItem.item_type.ilike(search_term),
                WardrobeItem.item_category.ilike(search_term),
                WardrobeItem.primary_color.ilike(search_term),
                WardrobeItem.pattern.ilike(search_term),
                WardrobeItem.material.ilike(search_term),
                WardrobeItem.user_notes.ilike(search_term)
            )
        )
    )
    
    # Count total results
    count_result = await db.execute(stmt)
    total = len(count_result.scalars().all())
    
    # Apply pagination and ordering
    offset = (page - 1) * per_page
    stmt = stmt.order_by(desc(WardrobeItem.created_at)).offset(offset).limit(per_page)
    
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    return WardrobeItemListResponse(
        items=[WardrobeItemResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        per_page=per_page,
        has_next=total > page * per_page
    )




@router.get(
    "/stats/summary",
    response_model=WardrobeStatsResponse,
    summary="Get wardrobe statistics",
    description="Get comprehensive statistics about the user's wardrobe"
)
async def get_wardrobe_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's wardrobe statistics"""
    
    # Get all user's wardrobe items
    stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id)
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    if not items:
        return WardrobeStatsResponse(
            total_items=0,
            items_by_category={},
            items_by_color={},
            items_by_formality={},
            most_common_type="",
            least_common_category="",
            color_diversity_score=0.0
        )

    total_items = len(items)
    now = datetime.now(timezone.utc)
    forgotten_cutoff = now - timedelta(days=30)

    # Category, color, formality, type counts
    items_by_category: Dict[str, int] = {}
    items_by_color: Dict[str, int] = {}
    items_by_formality: Dict[str, int] = {}
    type_counts: Dict[str, int] = {}
    season_breakdown: Dict[str, int] = {}
    color_hex_map: Dict[str, str] = {}

    # Smart wardrobe accumulators
    never_worn_count = 0
    forgotten_count = 0
    tops_count = 0
    bottoms_count = 0
    footwear_count = 0

    for item in items:
        cat = item.item_category or "unknown"
        items_by_category[cat] = items_by_category.get(cat, 0) + 1

        color = item.primary_color or "unknown"
        items_by_color[color] = items_by_color.get(color, 0) + 1
        if item.primary_color_hex and color not in color_hex_map:
            color_hex_map[color] = item.primary_color_hex

        formality = item.formality_level or "casual"
        items_by_formality[formality] = items_by_formality.get(formality, 0) + 1

        itype = item.item_type or "unknown"
        type_counts[itype] = type_counts.get(itype, 0) + 1

        # Season breakdown
        season_val = (item.season or "").lower()
        if season_val:
            for s in ["spring", "summer", "autumn", "winter", "all-season", "fall"]:
                if s in season_val:
                    key = "autumn" if s == "fall" else s
                    season_breakdown[key] = season_breakdown.get(key, 0) + 1
                    break
            else:
                season_breakdown[season_val] = season_breakdown.get(season_val, 0) + 1

        # Outfit combination counts
        if cat in ("tops", "shirts", "blouses"):
            tops_count += 1
        if cat == "bottoms":
            bottoms_count += 1
        if cat in ("footwear", "shoes"):
            footwear_count += 1

        # Wear stats
        if item.wear_count == 0:
            never_worn_count += 1
        elif item.last_worn_date:
            last_worn = item.last_worn_date
            if last_worn.tzinfo is None:
                last_worn = last_worn.replace(tzinfo=timezone.utc)
            if last_worn < forgotten_cutoff:
                forgotten_count += 1

    most_common_type = max(type_counts, key=lambda k: type_counts[k]) if type_counts else ""
    least_common_category = min(items_by_category, key=lambda k: items_by_category[k]) if items_by_category else ""
    color_diversity_score = min(len(items_by_color) / total_items, 1.0) if total_items > 0 else 0.0

    # Outfit combinations: tops × bottoms × max(footwear, 1)
    outfit_combinations = tops_count * max(bottoms_count, 1) * max(footwear_count, 1)

    # Color palette — top 10 colors with hex codes
    color_palette = [
        {"name": c, "hex": color_hex_map.get(c, ""), "count": str(cnt)}
        for c, cnt in sorted(items_by_color.items(), key=lambda x: -x[1])[:10]
    ]

    # Wardrobe health score (0-100)
    # 1. Wear rate (items worn at least once) — 30 pts
    worn_count = total_items - never_worn_count
    wear_rate_score = int((worn_count / total_items) * 30) if total_items > 0 else 0

    # 2. Category variety (tops+bottoms+footwear coverage) — 25 pts
    has_tops = tops_count > 0
    has_bottoms = bottoms_count > 0
    has_footwear = footwear_count > 0
    cat_score = int(((has_tops + has_bottoms + has_footwear) / 3) * 25)

    # 3. Color diversity — 20 pts
    diversity_score = int(min(color_diversity_score * 2, 1.0) * 20)

    # 4. Low forgotten rate — 15 pts
    forgotten_rate = forgotten_count / total_items if total_items > 0 else 0
    forgotten_score = int((1 - min(forgotten_rate, 1.0)) * 15)

    # 5. Season coverage (has items for 2+ seasons) — 10 pts
    season_count = len([s for s in season_breakdown if s != "all-season"])
    season_score = min(season_count * 5, 10)

    wardrobe_health_score = wear_rate_score + cat_score + diversity_score + forgotten_score + season_score

    return WardrobeStatsResponse(
        total_items=total_items,
        items_by_category=items_by_category,
        items_by_color=items_by_color,
        items_by_formality=items_by_formality,
        most_common_type=most_common_type,
        least_common_category=least_common_category,
        color_diversity_score=round(color_diversity_score, 2),
        outfit_combinations=outfit_combinations,
        color_palette=color_palette,
        never_worn_count=never_worn_count,
        forgotten_count=forgotten_count,
        season_breakdown=season_breakdown,
        wardrobe_health_score=wardrobe_health_score,
    )


@router.get(
    "/categories/list",
    response_model=List[str],
    summary="Get available categories",
    description="Get list of all available wardrobe item categories"
)
async def get_wardrobe_categories(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get list of all wardrobe categories used by the user"""
    
    stmt = select(WardrobeItem.item_category).where(
        WardrobeItem.user_id == current_user.id
    ).distinct()
    
    result = await db.execute(stmt)
    categories = [cat for cat, in result.fetchall() if cat]
    
    return sorted(categories)


@router.get(
    "/colors/palette",
    response_model=List[Dict[str, Any]],
    summary="Get color palette",
    description="Get user's wardrobe color palette with usage statistics"
)
async def get_color_palette(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get user's wardrobe color palette with usage statistics"""
    
    stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id)
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    # Group by color with hex codes
    color_stats = {}
    for item in items:
        color = item.primary_color
        hex_code = item.primary_color_hex
        
        if color:
            if color not in color_stats:
                color_stats[color] = {
                    "name": color,
                    "hex": hex_code,
                    "count": 0,
                    "percentage": 0.0
                }
            color_stats[color]["count"] += 1
    
    # Calculate percentages
    total_items = len(items)
    if total_items > 0:
        for color_data in color_stats.values():
            color_data["percentage"] = round((color_data["count"] / total_items) * 100, 1)
    
    # Sort by usage count
    palette = sorted(color_stats.values(), key=lambda x: x["count"], reverse=True)
    
    return palette


@router.get(
    "/suggestions",
    response_model=List[Dict[str, Any]],
    summary="Get outfit suggestions",
    description="Get AI-powered outfit suggestions based on wardrobe items and occasion"
)
async def get_outfit_suggestions(
    occasion: Optional[str] = Query(None, description="Filter suggestions by occasion"),
    suggestions: int = Query(10, ge=1, le=50, description="Number of suggestions to return"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get outfit suggestions based on user's wardrobe items"""
    
    # Get user's wardrobe items
    stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id)
    
    # Filter by occasion if specified
    if occasion:
        # For now, match formality levels with occasions
        occasion_formality_map = {
            'casual': ['casual', 'relaxed'],
            'business': ['business', 'formal', 'professional'],
            'formal': ['formal', 'black-tie', 'evening'],
            'party': ['party', 'cocktail', 'festive'],
            'date': ['smart casual', 'romantic', 'elegant'],
            'workout': ['athletic', 'sporty', 'active']
        }
        
        formality_levels = occasion_formality_map.get(occasion.lower(), [occasion.lower()])
        conditions = [WardrobeItem.formality_level.ilike(f"%{level}%") for level in formality_levels]
        if conditions:
            stmt = stmt.where(or_(*conditions))
    
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    if not items:
        return []
    
    # Group items by category for outfit suggestions
    items_by_category = {}
    for item in items:
        category = item.item_category or "unknown"
        if category not in items_by_category:
            items_by_category[category] = []
        items_by_category[category].append(item)
    
    # Generate basic outfit suggestions by combining items from different categories
    outfit_suggestions = []
    
    # Define outfit combination rules
    outfit_patterns = [
        ["tops", "bottoms", "footwear"],
        ["dresses", "footwear", "accessories"],
        ["tops", "bottoms", "outerwear", "footwear"],
        ["tops", "skirts", "footwear"],
        ["blazers", "tops", "bottoms", "footwear"]
    ]
    
    for pattern in outfit_patterns:
        if len(outfit_suggestions) >= suggestions:
            break
            
        # Check if we have items for this pattern
        available_categories = [cat for cat in pattern if cat in items_by_category and items_by_category[cat]]
        
        if len(available_categories) >= 2:  # Need at least 2 categories
            # Create suggestion
            suggestion_items = []
            for category in available_categories:
                if items_by_category[category]:
                    # Pick the first item (could be randomized or scored)
                    suggestion_items.append(items_by_category[category][0])
            
            if suggestion_items:
                outfit_suggestions.append({
                    "id": len(outfit_suggestions) + 1,
                    "items": [
                        {
                            "id": item.id,
                            "type": item.item_type,
                            "category": item.item_category,
                            "color": item.primary_color,
                            "color_hex": item.primary_color_hex,
                            "formality": item.formality_level,
                            "pattern": item.pattern
                        }
                        for item in suggestion_items
                    ],
                    "occasion": occasion or "general",
                    "style_notes": f"Suggested {occasion or 'general'} outfit combining {', '.join([item.item_category for item in suggestion_items])}",
                    "confidence_score": 0.8
                })
    
    # If we don't have enough suggestions, create some single-item highlights
    while len(outfit_suggestions) < min(suggestions, len(items)):
        remaining_items = [item for item in items if not any(
            item.id in [i["id"] for i in suggestion["items"]] 
            for suggestion in outfit_suggestions
        )]
        
        if not remaining_items:
            break
            
        item = remaining_items[0]
        outfit_suggestions.append({
            "id": len(outfit_suggestions) + 1,
            "items": [{
                "id": item.id,
                "type": item.item_type,
                "category": item.item_category,
                "color": item.primary_color,
                "color_hex": item.primary_color_hex,
                "formality": item.formality_level,
                "pattern": item.pattern
            }],
            "occasion": occasion or "general",
            "style_notes": f"Featured {item.item_category} piece in {item.primary_color}",
            "confidence_score": 0.6
        })
    
    return outfit_suggestions[:suggestions]


@router.post(
    "/filter",
    response_model=WardrobeItemListResponse,
    summary="Advanced wardrobe filtering",
    description="Apply advanced filters to wardrobe items"
)
async def filter_wardrobe_items(
    filter_request: WardrobeFilterRequest,
    page: int = Query(1, ge=1, description="Page number"),
    per_page: int = Query(20, ge=1, le=100, description="Items per page"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Apply advanced filters to wardrobe items"""
    
    # Build base query
    stmt = select(WardrobeItem).where(WardrobeItem.user_id == current_user.id)
    
    # Apply filters from request
    if filter_request.categories:
        stmt = stmt.where(WardrobeItem.item_category.in_(filter_request.categories))
    
    if filter_request.colors:
        stmt = stmt.where(WardrobeItem.primary_color.in_(filter_request.colors))
    
    if filter_request.formality_levels:
        stmt = stmt.where(WardrobeItem.formality_level.in_(filter_request.formality_levels))
    
    if filter_request.patterns:
        stmt = stmt.where(WardrobeItem.pattern.in_(filter_request.patterns))
    
    if filter_request.materials:
        stmt = stmt.where(WardrobeItem.material.in_(filter_request.materials))
    
    if filter_request.seasons:
        conditions = []
        for season in filter_request.seasons:
            conditions.append(WardrobeItem.season.ilike(f"%{season}%"))
        if conditions:
            stmt = stmt.where(or_(*conditions))
    
    # Count total results
    count_result = await db.execute(stmt)
    total = len(count_result.scalars().all())
    
    # Apply pagination and ordering
    offset = (page - 1) * per_page
    if filter_request.sort_by == "date_added":
        stmt = stmt.order_by(desc(WardrobeItem.created_at))
    elif filter_request.sort_by == "color":
        stmt = stmt.order_by(WardrobeItem.primary_color)
    elif filter_request.sort_by == "category":
        stmt = stmt.order_by(WardrobeItem.item_category)
    else:
        stmt = stmt.order_by(desc(WardrobeItem.created_at))
    
    stmt = stmt.offset(offset).limit(per_page)
    
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    return WardrobeItemListResponse(
        items=[WardrobeItemResponse.model_validate(item) for item in items],
        total=total,
        page=page,
        per_page=per_page,
        has_next=total > page * per_page
    )

@router.get(
    "/mission",
    response_model=Dict[str, Any],
    summary="Get current wardrobe mission",
)
@limiter.limit("30/minute")
async def get_wardrobe_mission(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Returns the current wardrobe health mission for the user."""
    week_start = datetime.now(timezone.utc) - timedelta(days=7)

    total_result = await db.execute(
        select(func.count(WardrobeItem.id)).where(
            WardrobeItem.user_id == current_user.id,
        )
    )
    total_items = total_result.scalar() or 0

    worn_result = await db.execute(
        select(WardrobeItem).where(
            WardrobeItem.user_id == current_user.id,
        ).limit(50)
    )
    items = worn_result.scalars().all()

    never_worn = [i for i in items if not getattr(i, 'wear_count', 0)]
    wear_counts = [getattr(i, 'wear_count', 0) or 0 for i in items]
    avg_wear = round(sum(wear_counts) / len(wear_counts), 1) if wear_counts else 0

    # Count outfit analyses this week (used for add_items + rotate_wardrobe progress)
    outfits_this_week_result = await db.execute(
        select(func.count(Outfit.id)).where(
            Outfit.user_id == current_user.id,
            Outfit.created_at >= week_start,
        )
    )
    outfits_this_week = outfits_this_week_result.scalar() or 0

    # Count items worn this week (used for wear_forgotten progress)
    worn_this_week_result = await db.execute(
        select(func.count(WardrobeItem.id)).where(
            WardrobeItem.user_id == current_user.id,
            WardrobeItem.last_worn_date >= week_start,
        )
    )
    worn_this_week = worn_this_week_result.scalar() or 0

    if len(never_worn) >= 5:
        target = min(3, len(never_worn))
        mission = {
            "type": "wear_forgotten",
            "title": "Rediscover Your Wardrobe",
            "description": f"{len(never_worn)} items never worn — wear {target} of them this week.",
            "target": target,
            "progress": min(worn_this_week, target),
            "reward_message": "Wardrobe Health +10 for rediscovering forgotten items!",
            "emoji": "🎯"
        }
    elif total_items < 10:
        mission = {
            "type": "add_items",
            "title": "Build Your Wardrobe",
            "description": "Analyse 3 outfits this week to grow your wardrobe data.",
            "target": 3,
            "progress": min(outfits_this_week, 3),
            "reward_message": "More data means better style insights!",
            "emoji": "📸"
        }
    elif avg_wear < 2:
        mission = {
            "type": "rotate_wardrobe",
            "title": "Mix It Up",
            "description": "Try a different outfit combination each day this week.",
            "target": 5,
            "progress": min(outfits_this_week, 5),
            "reward_message": "A varied wardrobe is a healthy wardrobe!",
            "emoji": "🔄"
        }
    else:
        mission = {
            "type": "maintain_streak",
            "title": "Stay Consistent",
            "description": "Analyse your outfit every day this week.",
            "target": 7,
            "progress": min(current_user.current_streak, 7),
            "reward_message": "Consistency is the foundation of great style!",
            "emoji": "🔥"
        }

    return mission


@router.get(
    "/{item_id}",
    response_model=WardrobeItemResponse,
    summary="Get specific wardrobe item",
    description="Get detailed information about a specific wardrobe item"
)
async def get_wardrobe_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Get specific wardrobe item"""
    
    stmt = select(WardrobeItem).where(
        WardrobeItem.id == item_id,
        WardrobeItem.user_id == current_user.id
    )
    result = await db.execute(stmt)
    item = result.scalar_one_or_none()
    
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wardrobe item not found"
        )
    
    return WardrobeItemResponse.model_validate(item)


@router.put(
    "/{item_id}",
    response_model=WardrobeItemResponse,
    summary="Update wardrobe item",
    description="Update wardrobe item details like tags, notes, or custom attributes"
)
async def update_wardrobe_item(
    item_id: int,
    item_update: WardrobeItemUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Update wardrobe item details"""
    
    stmt = select(WardrobeItem).where(
        WardrobeItem.id == item_id,
        WardrobeItem.user_id == current_user.id
    )
    result = await db.execute(stmt)
    item = result.scalar_one_or_none()
    
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wardrobe item not found"
        )
    
    # Update fields
    update_data = item_update.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        if hasattr(item, field):
            setattr(item, field, value)
    
    await db.commit()
    await db.refresh(item)
    
    return WardrobeItemResponse.model_validate(item)


@router.delete(
    "/{item_id}",
    response_model=Dict[str, str],
    summary="Delete wardrobe item",
    description="Remove a wardrobe item from the user's collection"
)
async def delete_wardrobe_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Delete wardrobe item"""
    
    stmt = select(WardrobeItem).where(
        WardrobeItem.id == item_id,
        WardrobeItem.user_id == current_user.id
    )
    result = await db.execute(stmt)
    item = result.scalar_one_or_none()
    
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Wardrobe item not found"
        )
    
    await db.delete(item)
    await db.commit()
    
    return {"message": "Wardrobe item deleted successfully"}