import { useState, useEffect, useCallback } from 'react';
import { aiAnalysisCache } from '../utils/aiAnalysisCache';
import { outfitApi } from '../api';
import ErrorHandler from '../utils/errorHandler';

export const useAIAnalysis = (imageUri, analysisType = 'outfit', options = {}) => {
  const {
    enabled = true,
    autoFetch = true,
    onSuccess,
    onError,
    retryCount = 3,
    retryDelay = 1000,
  } = options;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [fromCache, setFromCache] = useState(false);

  // Fetch analysis with caching
  const fetchAnalysis = useCallback(async (forceRefresh = false) => {
    if (!enabled || !imageUri) return;

    setLoading(true);
    setError(null);

    try {
      // Check cache first (unless force refresh)
      if (!forceRefresh) {
        const cachedResult = await aiAnalysisCache.getAnalysis(imageUri, analysisType);
        if (cachedResult) {
          setData(cachedResult);
          setFromCache(true);
          setLoading(false);
          onSuccess?.(cachedResult, true);
          return cachedResult;
        }
      }

      // Fetch from API with retry logic
      let lastError;
      for (let attempt = 0; attempt < retryCount; attempt++) {
        try {
          let response;
          
          switch (analysisType) {
            case 'outfit':
              response = await outfitApi.analyzeOutfit({ imageUri });
              break;
            case 'style':
              response = await outfitApi.analyzeStyle({ imageUri });
              break;
            case 'color':
              response = await outfitApi.analyzeColors({ imageUri });
              break;
            default:
              throw new Error(`Unsupported analysis type: ${analysisType}`);
          }

          if (response && response.data) {
            // Cache the result
            await aiAnalysisCache.storeAnalysis(imageUri, analysisType, response.data);
            
            setData(response.data);
            setFromCache(false);
            onSuccess?.(response.data, false);
            return response.data;
          }
          
          throw new Error('Invalid response from API');
        } catch (err) {
          lastError = err;
          
          if (attempt < retryCount - 1) {
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, retryDelay * (attempt + 1)));
          }
        }
      }
      
      throw lastError;
    } catch (err) {
      const errorMessage = err.message || 'Failed to analyze image';
      setError(errorMessage);
      onError?.(err);
      
      // Try to get the last known result from cache as fallback
      const fallbackResult = await aiAnalysisCache.getAnalysis(imageUri, analysisType);
      if (fallbackResult) {
        setData(fallbackResult);
        setFromCache(true);
        console.warn('Using cached fallback result due to API error');
      }
    } finally {
      setLoading(false);
    }
  }, [imageUri, analysisType, enabled, onSuccess, onError, retryCount, retryDelay]);

  // Auto-fetch on mount if enabled
  useEffect(() => {
    if (autoFetch && enabled && imageUri) {
      fetchAnalysis();
    }
  }, [fetchAnalysis, autoFetch, enabled, imageUri]);

  // Retry function
  const retry = useCallback(() => {
    fetchAnalysis(true);
  }, [fetchAnalysis]);

  // Refresh function (bypasses cache)
  const refresh = useCallback(() => {
    fetchAnalysis(true);
  }, [fetchAnalysis]);

  return {
    data,
    loading,
    error,
    fromCache,
    retry,
    refresh,
    fetchAnalysis: () => fetchAnalysis(false),
  };
};

// Hook for batch AI analysis
export const useBatchAIAnalysis = (images, analysisType = 'outfit', options = {}) => {
  const {
    enabled = true,
    batchSize = 3,
    onBatchComplete,
    onProgress,
  } = options;

  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);

  const processBatch = useCallback(async () => {
    if (!enabled || !images || images.length === 0) return;

    setLoading(true);
    setError(null);
    setProgress(0);

    const newResults = {};
    const batches = [];
    
    // Split images into batches
    for (let i = 0; i < images.length; i += batchSize) {
      batches.push(images.slice(i, i + batchSize));
    }

    try {
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        
        // Process batch concurrently
        const batchPromises = batch.map(async (imageUri) => {
          try {
            // Check cache first
            const cachedResult = await aiAnalysisCache.getAnalysis(imageUri, analysisType);
            if (cachedResult) {
              return { imageUri, result: cachedResult, fromCache: true };
            }

            // Fetch from API
            let response;
            switch (analysisType) {
              case 'outfit':
                response = await outfitApi.analyzeOutfit({ imageUri });
                break;
              case 'style':
                response = await outfitApi.analyzeStyle({ imageUri });
                break;
              case 'color':
                response = await outfitApi.analyzeColors({ imageUri });
                break;
              default:
                throw new Error(`Unsupported analysis type: ${analysisType}`);
            }

            if (response && response.data) {
              // Cache the result
              await aiAnalysisCache.storeAnalysis(imageUri, analysisType, response.data);
              return { imageUri, result: response.data, fromCache: false };
            }
            
            throw new Error('Invalid response from API');
          } catch (err) {
            return { imageUri, error: err.message, fromCache: false };
          }
        });

        const batchResults = await Promise.all(batchPromises);
        
        // Update results
        batchResults.forEach(({ imageUri, result, error, fromCache }) => {
          newResults[imageUri] = {
            data: result,
            error,
            fromCache,
            loading: false,
          };
        });

        setResults(prev => ({ ...prev, ...newResults }));
        
        // Update progress
        const completedCount = (batchIndex + 1) * batchSize;
        const newProgress = Math.min((completedCount / images.length) * 100, 100);
        setProgress(newProgress);
        onProgress?.(newProgress, completedCount, images.length);

        // Small delay between batches to avoid overwhelming the API
        if (batchIndex < batches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }

      onBatchComplete?.(newResults);
    } catch (err) {
      setError(err.message || 'Batch processing failed');
    } finally {
      setLoading(false);
    }
  }, [images, analysisType, enabled, batchSize, onBatchComplete, onProgress]);

  // Auto-start batch processing
  useEffect(() => {
    if (enabled && images && images.length > 0) {
      processBatch();
    }
  }, [processBatch, enabled, images]);

  return {
    results,
    loading,
    progress,
    error,
    retry: processBatch,
  };
};

// Hook for AI analysis with background preloading
export const useAIAnalysisWithPreload = (imageUri, preloadTypes = ['outfit', 'style', 'color']) => {
  const [analyses, setAnalyses] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const preloadAnalyses = useCallback(async () => {
    if (!imageUri) return;

    setLoading(true);
    setError(null);

    try {
      const results = {};
      
      // Try to get all analyses from cache first
      const cachedResults = await Promise.all(
        preloadTypes.map(type => aiAnalysisCache.getAnalysis(imageUri, type))
      );

      // Process cached results
      preloadTypes.forEach((type, index) => {
        if (cachedResults[index]) {
          results[type] = {
            data: cachedResults[index],
            loading: false,
            error: null,
            fromCache: true,
          };
        } else {
          results[type] = {
            data: null,
            loading: true,
            error: null,
            fromCache: false,
          };
        }
      });

      setAnalyses(results);

      // Fetch missing analyses in background
      const missingTypes = preloadTypes.filter((type, index) => !cachedResults[index]);
      
      if (missingTypes.length > 0) {
        missingTypes.forEach(async (type) => {
          try {
            let response;
            
            switch (type) {
              case 'outfit':
                response = await outfitApi.analyzeOutfit({ imageUri });
                break;
              case 'style':
                response = await outfitApi.analyzeStyle({ imageUri });
                break;
              case 'color':
                response = await outfitApi.analyzeColors({ imageUri });
                break;
              default:
                throw new Error(`Unsupported analysis type: ${type}`);
            }

            if (response && response.data) {
              // Cache the result
              await aiAnalysisCache.storeAnalysis(imageUri, type, response.data);
              
              // Update state
              setAnalyses(prev => ({
                ...prev,
                [type]: {
                  data: response.data,
                  loading: false,
                  error: null,
                  fromCache: false,
                },
              }));
            }
          } catch (err) {
            setAnalyses(prev => ({
              ...prev,
              [type]: {
                data: null,
                loading: false,
                error: err.message,
                fromCache: false,
              },
            }));
          }
        });
      }
    } catch (err) {
      setError(err.message || 'Failed to preload analyses');
    } finally {
      setLoading(false);
    }
  }, [imageUri, preloadTypes]);

  useEffect(() => {
    preloadAnalyses();
  }, [preloadAnalyses]);

  return {
    analyses,
    loading,
    error,
    refresh: preloadAnalyses,
  };
};

export default useAIAnalysis;