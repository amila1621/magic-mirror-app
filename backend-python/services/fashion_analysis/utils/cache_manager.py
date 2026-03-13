"""
Cache management for fashion analysis service
"""
import hashlib
import json
import pickle
import time
import logging
from typing import Any, Optional, Dict, List
from pathlib import Path
import threading
from dataclasses import dataclass
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)

@dataclass
class CacheEntry:
    """Cache entry with metadata"""
    key: str
    value: Any
    created_at: datetime
    accessed_at: datetime
    access_count: int
    ttl_seconds: Optional[int] = None
    size_bytes: int = 0

class CacheManager:
    """In-memory cache manager with TTL and LRU eviction"""
    
    def __init__(self, max_size_mb: int = 100, default_ttl: int = 3600):
        self.max_size_bytes = max_size_mb * 1024 * 1024
        self.default_ttl = default_ttl
        self.cache: Dict[str, CacheEntry] = {}
        self._lock = threading.RLock()
        self._current_size = 0
        
        # Statistics
        self.stats = {
            "hits": 0,
            "misses": 0,
            "evictions": 0,
            "total_size_mb": 0,
            "entry_count": 0
        }
    
    def get(self, key: str) -> Optional[Any]:
        """Get value from cache"""
        with self._lock:
            entry = self.cache.get(key)
            
            if entry is None:
                self.stats["misses"] += 1
                return None
            
            # Check TTL
            if self._is_expired(entry):
                self._remove_entry(key)
                self.stats["misses"] += 1
                return None
            
            # Update access metadata
            entry.accessed_at = datetime.now()
            entry.access_count += 1
            
            self.stats["hits"] += 1
            return entry.value
    
    def set(self, key: str, value: Any, ttl: Optional[int] = None) -> bool:
        """Set value in cache"""
        with self._lock:
            # Calculate value size
            try:
                size_bytes = len(pickle.dumps(value))
            except Exception:
                size_bytes = 1024  # Default estimate
            
            # Check if value is too large
            if size_bytes > self.max_size_bytes:
                logger.warning(f"Value too large for cache: {size_bytes} bytes")
                return False
            
            # Remove existing entry if it exists
            if key in self.cache:
                self._remove_entry(key)
            
            # Ensure we have space
            while (self._current_size + size_bytes > self.max_size_bytes and 
                   len(self.cache) > 0):
                self._evict_lru()
            
            # Create new entry
            entry = CacheEntry(
                key=key,
                value=value,
                created_at=datetime.now(),
                accessed_at=datetime.now(),
                access_count=1,
                ttl_seconds=ttl or self.default_ttl,
                size_bytes=size_bytes
            )
            
            self.cache[key] = entry
            self._current_size += size_bytes
            
            self._update_stats()
            return True
    
    def delete(self, key: str) -> bool:
        """Delete entry from cache"""
        with self._lock:
            if key in self.cache:
                self._remove_entry(key)
                self._update_stats()
                return True
            return False
    
    def clear(self):
        """Clear entire cache"""
        with self._lock:
            self.cache.clear()
            self._current_size = 0
            self._update_stats()
    
    def _is_expired(self, entry: CacheEntry) -> bool:
        """Check if cache entry is expired"""
        if entry.ttl_seconds is None:
            return False
        
        age_seconds = (datetime.now() - entry.created_at).total_seconds()
        return age_seconds > entry.ttl_seconds
    
    def _remove_entry(self, key: str):
        """Remove entry and update size"""
        if key in self.cache:
            entry = self.cache.pop(key)
            self._current_size -= entry.size_bytes
    
    def _evict_lru(self):
        """Evict least recently used entry"""
        if not self.cache:
            return
        
        # Find LRU entry
        lru_key = min(self.cache.keys(), 
                     key=lambda k: self.cache[k].accessed_at)
        
        self._remove_entry(lru_key)
        self.stats["evictions"] += 1
    
    def _update_stats(self):
        """Update cache statistics"""
        self.stats["entry_count"] = len(self.cache)
        self.stats["total_size_mb"] = self._current_size / (1024 * 1024)
    
    def cleanup_expired(self) -> int:
        """Remove all expired entries"""
        with self._lock:
            expired_keys = [
                key for key, entry in self.cache.items()
                if self._is_expired(entry)
            ]
            
            for key in expired_keys:
                self._remove_entry(key)
            
            self._update_stats()
            return len(expired_keys)
    
    def get_stats(self) -> Dict[str, Any]:
        """Get cache statistics"""
        with self._lock:
            total_requests = self.stats["hits"] + self.stats["misses"]
            hit_rate = self.stats["hits"] / total_requests if total_requests > 0 else 0
            
            return {
                **self.stats,
                "hit_rate": hit_rate,
                "miss_rate": 1 - hit_rate,
                "max_size_mb": self.max_size_bytes / (1024 * 1024),
                "utilization": self._current_size / self.max_size_bytes
            }
    
    def get_cache_info(self) -> List[Dict[str, Any]]:
        """Get detailed information about cache entries"""
        with self._lock:
            entries = []
            
            for key, entry in self.cache.items():
                age_seconds = (datetime.now() - entry.created_at).total_seconds()
                time_to_expire = None
                
                if entry.ttl_seconds:
                    time_to_expire = entry.ttl_seconds - age_seconds
                
                entries.append({
                    "key": key,
                    "size_bytes": entry.size_bytes,
                    "age_seconds": age_seconds,
                    "access_count": entry.access_count,
                    "time_to_expire": time_to_expire,
                    "is_expired": self._is_expired(entry)
                })
            
            return sorted(entries, key=lambda x: x["access_count"], reverse=True)

class ImageCache(CacheManager):
    """Specialized cache for image analysis results"""
    
    def __init__(self, max_size_mb: int = 50):
        super().__init__(max_size_mb, default_ttl=3600)  # 1 hour TTL
    
    def get_image_hash(self, image_data: bytes) -> str:
        """Generate hash for image data"""
        return hashlib.md5(image_data).hexdigest()
    
    def cache_analysis_result(self, image_hash: str, analysis_type: str, 
                            result: Dict[str, Any], ttl: int = 3600) -> bool:
        """Cache analysis result for specific image and analysis type"""
        cache_key = f"analysis_{analysis_type}_{image_hash}"
        return self.set(cache_key, result, ttl)
    
    def get_analysis_result(self, image_hash: str, 
                          analysis_type: str) -> Optional[Dict[str, Any]]:
        """Get cached analysis result"""
        cache_key = f"analysis_{analysis_type}_{image_hash}"
        return self.get(cache_key)
    
    def cache_color_analysis(self, image_hash: str, colors: List[Dict[str, Any]], 
                           harmony: Dict[str, Any]) -> bool:
        """Cache color analysis results"""
        result = {"colors": colors, "harmony": harmony}
        return self.cache_analysis_result(image_hash, "color", result)
    
    def get_color_analysis(self, image_hash: str) -> Optional[Dict[str, Any]]:
        """Get cached color analysis"""
        return self.get_analysis_result(image_hash, "color")
    
    def cache_style_analysis(self, image_hash: str, style_result: Dict[str, Any]) -> bool:
        """Cache style analysis results"""
        return self.cache_analysis_result(image_hash, "style", style_result)
    
    def get_style_analysis(self, image_hash: str) -> Optional[Dict[str, Any]]:
        """Get cached style analysis"""
        return self.get_analysis_result(image_hash, "style")
    
    def cache_clothing_detection(self, image_hash: str, 
                               detections: List[Dict[str, Any]]) -> bool:
        """Cache clothing detection results"""
        return self.cache_analysis_result(image_hash, "detection", 
                                        {"detections": detections})
    
    def get_clothing_detection(self, image_hash: str) -> Optional[List[Dict[str, Any]]]:
        """Get cached clothing detection results"""
        result = self.get_analysis_result(image_hash, "detection")
        return result["detections"] if result else None

class ModelCache(CacheManager):
    """Cache for model outputs and embeddings"""
    
    def __init__(self, max_size_mb: int = 200):
        super().__init__(max_size_mb, default_ttl=7200)  # 2 hour TTL
    
    def cache_model_output(self, model_name: str, input_hash: str, 
                         output: Any, ttl: int = 7200) -> bool:
        """Cache model output"""
        cache_key = f"model_{model_name}_{input_hash}"
        return self.set(cache_key, output, ttl)
    
    def get_model_output(self, model_name: str, input_hash: str) -> Optional[Any]:
        """Get cached model output"""
        cache_key = f"model_{model_name}_{input_hash}"
        return self.get(cache_key)
    
    def cache_embedding(self, model_name: str, input_hash: str, 
                       embedding: Any, ttl: int = 86400) -> bool:  # 24 hours
        """Cache model embedding"""
        cache_key = f"embedding_{model_name}_{input_hash}"
        return self.set(cache_key, embedding, ttl)
    
    def get_embedding(self, model_name: str, input_hash: str) -> Optional[Any]:
        """Get cached embedding"""
        cache_key = f"embedding_{model_name}_{input_hash}"
        return self.get(cache_key)

# Global cache instances
image_cache = ImageCache(max_size_mb=50)
model_cache = ModelCache(max_size_mb=200)
general_cache = CacheManager(max_size_mb=50)

def cleanup_all_caches():
    """Cleanup expired entries in all caches"""
    caches = [image_cache, model_cache, general_cache]
    total_cleaned = 0
    
    for cache in caches:
        cleaned = cache.cleanup_expired()
        total_cleaned += cleaned
    
    if total_cleaned > 0:
        logger.info(f"Cleaned up {total_cleaned} expired cache entries")
    
    return total_cleaned

def get_all_cache_stats() -> Dict[str, Dict[str, Any]]:
    """Get statistics for all caches"""
    return {
        "image_cache": image_cache.get_stats(),
        "model_cache": model_cache.get_stats(),
        "general_cache": general_cache.get_stats()
    }