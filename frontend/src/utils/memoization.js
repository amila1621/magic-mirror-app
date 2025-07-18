import { useMemo, useCallback, useRef, useState, useEffect } from 'react';
import React from 'react';

// Simple memoization utility
export const memoize = (fn, keyGenerator) => {
  const cache = new Map();
  
  return function(...args) {
    const key = keyGenerator ? keyGenerator(...args) : JSON.stringify(args);
    
    if (cache.has(key)) {
      return cache.get(key);
    }
    
    const result = fn.apply(this, args);
    cache.set(key, result);
    
    // Prevent memory leaks by limiting cache size
    if (cache.size > 100) {
      const firstKey = cache.keys().next().value;
      cache.delete(firstKey);
    }
    
    return result;
  };
};

// Memoization hook for expensive calculations
export const useMemoizedValue = (factory, deps) => {
  return useMemo(factory, deps);
};

// Memoized callback hook
export const useMemoizedCallback = (callback, deps) => {
  return useCallback(callback, deps);
};

// Stable reference hook - returns the same reference until dependencies change
export const useStableReference = (value, deps) => {
  const ref = useRef(value);
  
  useMemo(() => {
    ref.current = value;
  }, deps);
  
  return ref.current;
};

// Debounced value hook
export const useDebouncedValue = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    
    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);
  
  return debouncedValue;
};

// Memoized selector for complex state
export const useMemoizedSelector = (selector, equalityFn) => {
  const lastResult = useRef();
  const lastArgs = useRef();
  
  return useMemo(() => {
    const result = selector();
    
    if (equalityFn && lastResult.current !== undefined) {
      if (equalityFn(lastResult.current, result)) {
        return lastResult.current;
      }
    }
    
    lastResult.current = result;
    return result;
  }, [selector, equalityFn]);
};

// Memoized component creator
export const createMemoizedComponent = (Component, areEqual) => {
  return React.memo(Component, areEqual);
};

// Deep equality check for objects (use sparingly)
export const deepEqual = (a, b) => {
  if (a === b) return true;
  
  if (a == null || b == null) return false;
  
  if (typeof a !== typeof b) return false;
  
  if (typeof a !== 'object') return a === b;
  
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  
  if (keysA.length !== keysB.length) return false;
  
  for (let key of keysA) {
    if (!keysB.includes(key)) return false;
    if (!deepEqual(a[key], b[key])) return false;
  }
  
  return true;
};

// Shallow equality check for objects
export const shallowEqual = (a, b) => {
  if (a === b) return true;
  
  if (a == null || b == null) return false;
  
  if (typeof a !== 'object' || typeof b !== 'object') return a === b;
  
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  
  if (keysA.length !== keysB.length) return false;
  
  for (let key of keysA) {
    if (!keysB.includes(key) || a[key] !== b[key]) return false;
  }
  
  return true;
};

// Memoized API response cache
export class APICache {
  constructor(maxSize = 50, ttl = 5 * 60 * 1000) { // 5 minutes default TTL
    this.cache = new Map();
    this.maxSize = maxSize;
    this.ttl = ttl;
  }
  
  generateKey(url, params) {
    return `${url}${params ? `?${JSON.stringify(params)}` : ''}`;
  }
  
  get(url, params) {
    const key = this.generateKey(url, params);
    const cached = this.cache.get(key);
    
    if (cached) {
      const { data, timestamp } = cached;
      if (Date.now() - timestamp < this.ttl) {
        return data;
      } else {
        this.cache.delete(key);
      }
    }
    
    return null;
  }
  
  set(url, params, data) {
    const key = this.generateKey(url, params);
    
    // Remove oldest entry if cache is full
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
    });
  }
  
  clear() {
    this.cache.clear();
  }
  
  remove(url, params) {
    const key = this.generateKey(url, params);
    this.cache.delete(key);
  }
}

// Global API cache instance
export const apiCache = new APICache();

// Image prefetch utility
export const prefetchImages = async (imageUrls) => {
  if (!imageUrls || !Array.isArray(imageUrls)) {
    return [];
  }
  
  const validUrls = imageUrls.filter(url => 
    url && typeof url === 'string' && url.trim() !== ''
  );
  
  if (validUrls.length === 0) {
    return [];
  }
  
  try {
    const { Image } = require('react-native');
    
    const prefetchPromises = validUrls.map(async (url) => {
      try {
        await Image.prefetch(url);
        return { url, success: true };
      } catch (error) {
        console.warn(`Failed to prefetch image: ${url}`, error);
        return { url, success: false, error };
      }
    });
    
    const results = await Promise.allSettled(prefetchPromises);
    return results.map(result => result.value || result.reason);
  } catch (error) {
    console.error('Error in prefetchImages:', error);
    return [];
  }
};

// Memoized API hook
export const useMemoizedAPI = (apiCall, deps, options = {}) => {
  const { 
    enabled = true, 
    cacheKey, 
    refetchInterval,
    onSuccess,
    onError 
  } = options;
  
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  
  const memoizedApiCall = useMemoizedCallback(apiCall, deps);
  
  const fetchData = useMemoizedCallback(async () => {
    if (!enabled) return;
    
    setLoading(true);
    setError(null);
    
    try {
      // Check cache first
      if (cacheKey) {
        const cachedData = apiCache.get(cacheKey);
        if (cachedData) {
          setData(cachedData);
          setLoading(false);
          onSuccess?.(cachedData);
          return;
        }
      }
      
      const result = await memoizedApiCall();
      
      // Cache the result
      if (cacheKey) {
        apiCache.set(cacheKey, null, result);
      }
      
      setData(result);
      onSuccess?.(result);
    } catch (err) {
      setError(err);
      onError?.(err);
    } finally {
      setLoading(false);
    }
  }, [enabled, cacheKey, memoizedApiCall, onSuccess, onError]);
  
  useEffect(() => {
    fetchData();
  }, [fetchData]);
  
  // Set up refetch interval if specified
  useEffect(() => {
    if (refetchInterval && enabled) {
      const interval = setInterval(fetchData, refetchInterval);
      return () => clearInterval(interval);
    }
  }, [refetchInterval, enabled, fetchData]);
  
  const refetch = useMemoizedCallback(() => {
    if (cacheKey) {
      apiCache.remove(cacheKey);
    }
    fetchData();
  }, [cacheKey, fetchData]);
  
  return {
    data,
    loading,
    error,
    refetch,
  };
};

export default {
  memoize,
  useMemoizedValue,
  useMemoizedCallback,
  useStableReference,
  useDebouncedValue,
  useMemoizedSelector,
  createMemoizedComponent,
  deepEqual,
  shallowEqual,
  APICache,
  apiCache,
  useMemoizedAPI,
  prefetchImages,
};