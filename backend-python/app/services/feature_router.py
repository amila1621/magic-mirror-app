"""
Feature Router Service for intelligent AI model selection and routing

This service implements the core logic for:
- Selecting appropriate AI models based on request type and user context
- Managing user quotas and budgets
- Load balancing across model instances
- Implementing fallback strategies
- Cost tracking and optimization
"""

import logging
from typing import Dict, List, Optional, Any, Tuple
from enum import Enum
from datetime import datetime, timedelta, timezone
import asyncio
from dataclasses import dataclass
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, func
import json

from app.models.feature_quota import FeatureQuota, FeatureType, QuotaPeriod
from app.models.feature_usage import FeatureUsage, UsageStatus, AIModel
from app.models.user import User
from app.models.outfit import Outfit
from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class RoutingStrategy(str, Enum):
    """Available routing strategies"""
    FASTEST = "fastest"           # Route to fastest available model
    CHEAPEST = "cheapest"         # Route to cheapest model
    HIGHEST_QUALITY = "highest_quality"  # Route to most accurate model
    LOAD_BALANCED = "load_balanced"      # Distribute load evenly
    USER_PREFERENCE = "user_preference"  # Use user's preferred model
    QUOTA_OPTIMIZED = "quota_optimized"  # Optimize based on remaining quota


class ModelCapability(str, Enum):
    """Model capabilities"""
    QUICK_SCORING = "quick_scoring"
    DETAILED_ANALYSIS = "detailed_analysis"
    STYLE_SEARCH = "style_search"
    VIRTUAL_TRYON = "virtual_tryon"
    COLOR_ANALYSIS = "color_analysis"
    PATTERN_RECOGNITION = "pattern_recognition"
    FABRIC_DETECTION = "fabric_detection"


@dataclass
class ModelInfo:
    """Information about an AI model"""
    name: str
    ai_model: AIModel
    capabilities: List[ModelCapability]
    cost_per_use: float
    avg_processing_time_ms: int
    quality_score: float  # 0-1 scale
    max_concurrent_requests: int
    current_load: int = 0
    is_available: bool = True
    endpoint_url: Optional[str] = None
    priority: int = 5  # 1-10, higher = more priority


@dataclass
class RoutingRequest:
    """Request for AI model routing"""
    user_id: int
    feature_type: FeatureType
    input_data: Dict[str, Any]
    priority: int = 5
    strategy: RoutingStrategy = RoutingStrategy.LOAD_BALANCED
    max_cost: Optional[float] = None
    max_processing_time_ms: Optional[int] = None
    required_capabilities: Optional[List[ModelCapability]] = None
    session_id: Optional[str] = None
    user_agent: Optional[str] = None
    ip_address: Optional[str] = None
    is_premium: bool = False


@dataclass
class RoutingResult:
    """Result of routing decision"""
    selected_model: ModelInfo
    quota: FeatureQuota
    estimated_cost: float
    estimated_processing_time_ms: int
    routing_strategy: RoutingStrategy
    routing_reason: str
    fallback_models: List[ModelInfo]
    usage_record: FeatureUsage


class FeatureRouterService:
    """
    Core service for intelligent AI model routing and quota management
    """

    def __init__(self):
        self.logger = logging.getLogger(__name__)
        self._models = self._initialize_models()
        self._load_stats = {}  # Track model load statistics

    def _initialize_models(self) -> Dict[AIModel, ModelInfo]:
        """Initialize available AI models with their capabilities and characteristics"""
        return {
            AIModel.CLAUDE_ANTHROPIC: ModelInfo(
                name="Claude Anthropic",
                ai_model=AIModel.CLAUDE_ANTHROPIC,
                capabilities=[
                    ModelCapability.QUICK_SCORING,
                    ModelCapability.DETAILED_ANALYSIS,
                    ModelCapability.COLOR_ANALYSIS,
                    ModelCapability.FABRIC_DETECTION,
                    ModelCapability.PATTERN_RECOGNITION
                ],
                cost_per_use=0.05,
                avg_processing_time_ms=3000,
                quality_score=0.95,
                max_concurrent_requests=20,
                endpoint_url="/api/models/claude"
            ),
            AIModel.FASHIONCLIP: ModelInfo(
                name="Fashion Analysis Microservice",
                ai_model=AIModel.FASHIONCLIP,
                capabilities=[
                    ModelCapability.QUICK_SCORING,
                    ModelCapability.DETAILED_ANALYSIS,
                    ModelCapability.STYLE_SEARCH,
                    ModelCapability.COLOR_ANALYSIS,
                    ModelCapability.PATTERN_RECOGNITION,
                    ModelCapability.FABRIC_DETECTION,
                ],
                cost_per_use=0.01,
                avg_processing_time_ms=1500,
                quality_score=0.80,
                max_concurrent_requests=10,
                endpoint_url="/api/v1/analyze",
                priority=6,
            ),
            AIModel.FASHN: ModelInfo(
                name="FASHN Try-On v1.6",
                ai_model=AIModel.FASHN,
                capabilities=[
                    ModelCapability.VIRTUAL_TRYON
                ],
                cost_per_use=0.075,
                avg_processing_time_ms=9000,
                quality_score=0.85,
                max_concurrent_requests=6,
                endpoint_url="https://api.fashn.ai/v1/run"
            ),
            AIModel.FALLBACK: ModelInfo(
                name="Fallback Service",
                ai_model=AIModel.FALLBACK,
                capabilities=[
                    ModelCapability.QUICK_SCORING,
                    ModelCapability.COLOR_ANALYSIS
                ],
                cost_per_use=0.001,
                avg_processing_time_ms=500,
                quality_score=0.50,
                max_concurrent_requests=100,
                priority=1  # Lowest priority
            )
        }

    async def route_request(
        self, 
        db: AsyncSession, 
        request: RoutingRequest
    ) -> RoutingResult:
        """
        Main routing method - selects best AI model for the request
        
        Args:
            db: Database session
            request: Routing request with user context and requirements
            
        Returns:
            RoutingResult with selected model and routing information
            
        Raises:
            ValueError: If no suitable model found or quota exceeded
        """
        self.logger.info(f"Routing request for user {request.user_id}, feature {request.feature_type}")
        
        # 1. Get user's quota for this feature
        quota = await self._get_or_create_quota(db, request.user_id, request.feature_type, request.is_premium)
        
        # 2. Check if user can use this feature
        if not quota.can_use_feature:
            raise ValueError(f"Quota exceeded or feature disabled for {request.feature_type}")
        
        # 3. Get available models for this feature type
        available_models = await self._get_available_models(request.feature_type, request.required_capabilities)
        
        if not available_models:
            raise ValueError(f"No available models for feature {request.feature_type}")
        
        # 4. Apply routing strategy to select best model
        selected_model, reasoning = await self._apply_routing_strategy(
            available_models, 
            request, 
            quota
        )
        
        # 5. Create usage record
        usage_record = await self._create_usage_record(
            db, 
            request, 
            quota, 
            selected_model
        )
        
        # 6. Prepare fallback models
        fallback_models = [m for m in available_models if m.ai_model != selected_model.ai_model]
        fallback_models.sort(key=lambda x: (-x.quality_score, x.cost_per_use))
        
        result = RoutingResult(
            selected_model=selected_model,
            quota=quota,
            estimated_cost=selected_model.cost_per_use,
            estimated_processing_time_ms=selected_model.avg_processing_time_ms,
            routing_strategy=request.strategy,
            routing_reason=reasoning,
            fallback_models=fallback_models[:3],  # Top 3 fallbacks
            usage_record=usage_record
        )
        
        self.logger.info(f"Selected {selected_model.name} for {request.feature_type} - {reasoning}")
        return result

    async def _get_or_create_quota(
        self,
        db: AsyncSession,
        user_id: int,
        feature_type: FeatureType,
        is_premium: bool = False
    ) -> FeatureQuota:
        """Get or create quota for user and feature type"""

        # Try to get existing quota
        stmt = select(FeatureQuota).where(
            and_(
                FeatureQuota.user_id == user_id,
                FeatureQuota.feature_type == feature_type
            )
        )
        result = await db.execute(stmt)
        quota = result.scalar_one_or_none()

        if quota:
            # Check if quota needs reset
            if quota.next_reset_at and datetime.now(timezone.utc) >= quota.next_reset_at:
                quota.reset_quota()

            # Sync limits whenever the stored limit doesn't match the expected tier limit
            expected = self._get_default_quota_limits(feature_type, is_premium)
            if quota.quota_limit != expected['limit']:
                quota.quota_limit = expected['limit']
                quota.reset_period = expected['period']
                quota.is_premium_feature = expected['is_premium']

            await db.commit()
            return quota

        # Create new quota with tier-appropriate limits
        default_limits = self._get_default_quota_limits(feature_type, is_premium)

        quota = FeatureQuota(
            user_id=user_id,
            feature_type=feature_type,
            quota_limit=default_limits['limit'],
            reset_period=default_limits['period'],
            is_premium_feature=default_limits['is_premium'],
            cost_per_use=default_limits['cost_per_use']
        )

        # Set initial reset time
        quota.reset_quota()

        db.add(quota)
        await db.commit()
        await db.refresh(quota)

        return quota

    def _get_default_quota_limits(self, feature_type: FeatureType, is_premium: bool = False) -> Dict[str, Any]:
        """Get quota limits for a feature based on the user's subscription tier."""
        free_limits = {
            FeatureType.QUICK_SCORE: {
                'limit': 10,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.01
            },
            FeatureType.DETAILED_ANALYSIS: {
                'limit': 5,
                'period': QuotaPeriod.MONTHLY,
                'is_premium': True,
                'cost_per_use': 0.05
            },
            FeatureType.STYLE_SEARCH: {
                'limit': 5,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.02
            },
            FeatureType.VIRTUAL_TRYON: {
                'limit': 0,  # Not available on free tier
                'period': QuotaPeriod.MONTHLY,
                'is_premium': True,
                'cost_per_use': 0.075
            },
            FeatureType.CHAT: {
                'limit': 20,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.02
            }
        }
        premium_limits = {
            FeatureType.QUICK_SCORE: {
                'limit': 999,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.01
            },
            FeatureType.DETAILED_ANALYSIS: {
                'limit': 999,
                'period': QuotaPeriod.MONTHLY,
                'is_premium': True,
                'cost_per_use': 0.05
            },
            FeatureType.STYLE_SEARCH: {
                'limit': 999,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.02
            },
            FeatureType.VIRTUAL_TRYON: {
                'limit': 30,
                'period': QuotaPeriod.MONTHLY,
                'is_premium': True,
                'cost_per_use': 0.075
            },
            FeatureType.CHAT: {
                'limit': 999,
                'period': QuotaPeriod.DAILY,
                'is_premium': False,
                'cost_per_use': 0.02
            }
        }

        defaults = premium_limits if is_premium else free_limits
        return defaults.get(feature_type, {
            'limit': 10,
            'period': QuotaPeriod.DAILY,
            'is_premium': False,
            'cost_per_use': 0.01
        })

    async def _get_available_models(
        self, 
        feature_type: FeatureType,
        required_capabilities: Optional[List[ModelCapability]] = None
    ) -> List[ModelInfo]:
        """Get available models that can handle the feature type"""
        
        # Map feature types to required capabilities
        feature_capability_map = {
            FeatureType.QUICK_SCORE: [ModelCapability.QUICK_SCORING],
            FeatureType.DETAILED_ANALYSIS: [ModelCapability.DETAILED_ANALYSIS],
            FeatureType.STYLE_SEARCH: [ModelCapability.STYLE_SEARCH],
            FeatureType.VIRTUAL_TRYON: [ModelCapability.VIRTUAL_TRYON]
        }
        
        needed_capabilities = required_capabilities or feature_capability_map.get(feature_type, [])
        
        available_models = []
        for model in self._models.values():
            if not model.is_available:
                continue
                
            # Check if model has required capabilities
            has_required_capabilities = all(
                cap in model.capabilities for cap in needed_capabilities
            )
            
            if has_required_capabilities:
                # Update current load (in real implementation, this would query actual load)
                model.current_load = await self._get_model_current_load(model.ai_model)
                
                if model.current_load < model.max_concurrent_requests:
                    available_models.append(model)
        
        return available_models

    async def _get_model_current_load(self, ai_model: AIModel) -> int:
        """Get current load for a model (placeholder implementation)"""
        # In real implementation, this would query model instances or load balancer
        # For now, return a simulated load
        return self._load_stats.get(ai_model, 0)

    async def _apply_routing_strategy(
        self,
        available_models: List[ModelInfo],
        request: RoutingRequest,
        quota: FeatureQuota
    ) -> Tuple[ModelInfo, str]:
        """Apply routing strategy to select best model"""
        
        strategy = request.strategy
        reasoning = ""
        
        if strategy == RoutingStrategy.FASTEST:
            model = min(available_models, key=lambda m: m.avg_processing_time_ms)
            reasoning = f"Selected fastest model ({model.avg_processing_time_ms}ms avg)"
            
        elif strategy == RoutingStrategy.CHEAPEST:
            model = min(available_models, key=lambda m: m.cost_per_use)
            reasoning = f"Selected cheapest model (${model.cost_per_use} per use)"
            
        elif strategy == RoutingStrategy.HIGHEST_QUALITY:
            model = max(available_models, key=lambda m: m.quality_score)
            reasoning = f"Selected highest quality model ({model.quality_score:.2f} quality score)"
            
        elif strategy == RoutingStrategy.LOAD_BALANCED:
            # Select model with lowest current load percentage
            model = min(available_models, key=lambda m: m.current_load / m.max_concurrent_requests)
            load_pct = model.current_load / model.max_concurrent_requests * 100
            reasoning = f"Selected least loaded model ({load_pct:.1f}% load)"
            
        elif strategy == RoutingStrategy.QUOTA_OPTIMIZED:
            # Balance cost vs remaining quota
            remaining_quota = quota.remaining_quota
            if remaining_quota > 20:
                # Plenty of quota left, prioritize quality
                model = max(available_models, key=lambda m: m.quality_score)
                reasoning = f"Plenty of quota remaining ({remaining_quota}), selected highest quality"
            else:
                # Low quota, prioritize cost
                model = min(available_models, key=lambda m: m.cost_per_use)
                reasoning = f"Low quota remaining ({remaining_quota}), selected cheapest model"
                
        else:  # Default to load balanced
            model = min(available_models, key=lambda m: m.current_load / m.max_concurrent_requests)
            reasoning = "Default load-balanced selection"
        
        # Apply budget constraints if specified
        if request.max_cost and model.cost_per_use > request.max_cost:
            budget_models = [m for m in available_models if m.cost_per_use <= request.max_cost]
            if budget_models:
                model = max(budget_models, key=lambda m: m.quality_score)
                reasoning += f" (budget-constrained to ${request.max_cost})"
            else:
                raise ValueError(f"No models available within budget ${request.max_cost}")
        
        # Apply time constraints if specified
        if request.max_processing_time_ms and model.avg_processing_time_ms > request.max_processing_time_ms:
            fast_models = [m for m in available_models if m.avg_processing_time_ms <= request.max_processing_time_ms]
            if fast_models:
                model = max(fast_models, key=lambda m: m.quality_score)
                reasoning += f" (time-constrained to {request.max_processing_time_ms}ms)"
            else:
                raise ValueError(f"No models available within time constraint {request.max_processing_time_ms}ms")
        
        return model, reasoning

    async def _create_usage_record(
        self,
        db: AsyncSession,
        request: RoutingRequest,
        quota: FeatureQuota,
        selected_model: ModelInfo
    ) -> FeatureUsage:
        """Create usage tracking record"""
        
        usage = FeatureUsage(
            user_id=request.user_id,
            quota_id=quota.id,
            feature_type=request.feature_type,
            ai_model_used=selected_model.ai_model,
            status=UsageStatus.PENDING,
            input_data=request.input_data,
            cost=selected_model.cost_per_use,
            session_id=request.session_id,
            user_agent=request.user_agent,
            ip_address=request.ip_address,
            model_endpoint=selected_model.endpoint_url,
            routing_strategy=request.strategy.value
        )
        
        db.add(usage)
        await db.commit()
        await db.refresh(usage)
        
        # Update quota usage
        quota.increment_usage(selected_model.cost_per_use)
        await db.commit()
        
        return usage

    async def mark_usage_started(
        self, 
        db: AsyncSession, 
        usage_id: int,
        server_instance: Optional[str] = None
    ) -> None:
        """Mark a usage record as started"""
        
        stmt = select(FeatureUsage).where(FeatureUsage.id == usage_id)
        result = await db.execute(stmt)
        usage = result.scalar_one_or_none()
        
        if usage:
            usage.mark_started()
            if server_instance:
                usage.server_instance = server_instance
            
            # Update model load tracking
            self._load_stats[usage.ai_model_used] = self._load_stats.get(usage.ai_model_used, 0) + 1
            
            await db.commit()

    async def mark_usage_completed(
        self,
        db: AsyncSession,
        usage_id: int,
        output_data: Optional[Dict[str, Any]] = None,
        processing_time_ms: Optional[int] = None,
        model_confidence: Optional[float] = None,
        quality_score: Optional[float] = None
    ) -> None:
        """Mark a usage record as completed"""
        
        stmt = select(FeatureUsage).where(FeatureUsage.id == usage_id)
        result = await db.execute(stmt)
        usage = result.scalar_one_or_none()
        
        if usage:
            usage.mark_completed(output_data, processing_time_ms, model_confidence, quality_score)
            
            # Update model load tracking
            current_load = self._load_stats.get(usage.ai_model_used, 0)
            self._load_stats[usage.ai_model_used] = max(0, current_load - 1)
            
            await db.commit()

    async def mark_usage_failed(
        self,
        db: AsyncSession,
        usage_id: int,
        error_message: str,
        error_code: Optional[str] = None
    ) -> None:
        """Mark a usage record as failed"""
        
        stmt = select(FeatureUsage).where(FeatureUsage.id == usage_id)
        result = await db.execute(stmt)
        usage = result.scalar_one_or_none()
        
        if usage:
            # Quota is charged when the usage record is created; give it back so
            # failed attempts (and the fallback retry that follows) cost nothing.
            # Only refund attempts that never completed: routes also call this when
            # post-processing fails after a successful (already paid) AI call.
            if usage.status in (UsageStatus.PENDING, UsageStatus.PROCESSING):
                quota = await db.get(FeatureQuota, usage.quota_id)
                if quota:
                    quota.refund_usage(usage.cost)

            usage.mark_failed(error_message, error_code)

            # Update model load tracking
            current_load = self._load_stats.get(usage.ai_model_used, 0)
            self._load_stats[usage.ai_model_used] = max(0, current_load - 1)
            
            await db.commit()

    async def get_fallback_model(
        self,
        db: AsyncSession,
        failed_usage_id: int
    ) -> Optional[RoutingResult]:
        """Get fallback model when primary model fails"""
        
        # Get the failed usage record
        stmt = select(FeatureUsage).where(FeatureUsage.id == failed_usage_id)
        result = await db.execute(stmt)
        failed_usage = result.scalar_one_or_none()
        
        if not failed_usage:
            return None
        
        # Create new routing request for fallback
        request = RoutingRequest(
            user_id=failed_usage.user_id,
            feature_type=failed_usage.feature_type,
            input_data=failed_usage.input_data or {},
            strategy=RoutingStrategy.CHEAPEST,  # Use cheapest fallback
            session_id=failed_usage.session_id
        )
        
        try:
            # Get available models excluding the failed one
            available_models = await self._get_available_models(request.feature_type)
            available_models = [m for m in available_models if m.ai_model != failed_usage.ai_model_used]
            
            if not available_models:
                return None
            
            # Get quota
            quota = await self._get_or_create_quota(db, request.user_id, request.feature_type)
            
            if not quota.can_use_feature:
                return None
            
            # Select fallback model (cheapest available)
            selected_model = min(available_models, key=lambda m: m.cost_per_use)
            
            # Create usage record
            usage_record = await self._create_usage_record(db, request, quota, selected_model)
            
            return RoutingResult(
                selected_model=selected_model,
                quota=quota,
                estimated_cost=selected_model.cost_per_use,
                estimated_processing_time_ms=selected_model.avg_processing_time_ms,
                routing_strategy=RoutingStrategy.CHEAPEST,
                routing_reason=f"Fallback after {failed_usage.ai_model_used.value} failed",
                fallback_models=[],
                usage_record=usage_record
            )
            
        except Exception as e:
            self.logger.error(f"Failed to get fallback model: {e}")
            return None

    async def get_usage_analytics(
        self,
        db: AsyncSession,
        user_id: Optional[int] = None,
        days: int = 30
    ) -> Dict[str, Any]:
        """Get usage analytics for optimization"""
        
        start_date = datetime.now(timezone.utc) - timedelta(days=days)
        
        # Build base query
        stmt = select(FeatureUsage).where(FeatureUsage.created_at >= start_date)
        
        if user_id:
            stmt = stmt.where(FeatureUsage.user_id == user_id)
        
        result = await db.execute(stmt)
        usage_records = result.scalars().all()
        
        # Calculate analytics
        total_requests = len(usage_records)
        successful_requests = len([u for u in usage_records if u.status == UsageStatus.COMPLETED])
        failed_requests = len([u for u in usage_records if u.status == UsageStatus.FAILED])
        
        success_rate = (successful_requests / total_requests * 100) if total_requests > 0 else 0
        
        # Model performance stats
        model_stats = {}
        for usage in usage_records:
            model = usage.ai_model_used.value
            if model not in model_stats:
                model_stats[model] = {
                    'requests': 0,
                    'successes': 0,
                    'failures': 0,
                    'total_cost': 0.0,
                    'avg_processing_time': 0,
                    'processing_times': []
                }
            
            stats = model_stats[model]
            stats['requests'] += 1
            stats['total_cost'] += usage.cost or 0
            
            if usage.status == UsageStatus.COMPLETED:
                stats['successes'] += 1
                if usage.processing_time_ms:
                    stats['processing_times'].append(usage.processing_time_ms)
            elif usage.status == UsageStatus.FAILED:
                stats['failures'] += 1
        
        # Calculate averages
        for model, stats in model_stats.items():
            if stats['processing_times']:
                stats['avg_processing_time'] = sum(stats['processing_times']) / len(stats['processing_times'])
            stats['success_rate'] = (stats['successes'] / stats['requests'] * 100) if stats['requests'] > 0 else 0
            del stats['processing_times']  # Remove raw data
        
        return {
            'period_days': days,
            'total_requests': total_requests,
            'successful_requests': successful_requests,
            'failed_requests': failed_requests,
            'success_rate': success_rate,
            'model_performance': model_stats,
            'current_model_loads': self._load_stats
        }


# Global instance
feature_router = FeatureRouterService()