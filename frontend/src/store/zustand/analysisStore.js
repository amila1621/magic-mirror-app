import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import secureZustandStorage from '../../utils/secureZustandStorage';
import Logger from '../../utils/logger';
import { FEATURE_TYPES } from './quotaStore';

// Analysis status types
export const ANALYSIS_STATUS = {
  IDLE: 'idle',
  LOADING: 'loading',
  SUCCESS: 'success',
  ERROR: 'error',
  CANCELLED: 'cancelled'
};

// Result types for different AI services
export const RESULT_TYPES = {
  QUICK_SCORE: 'quick_score',
  DETAILED_ANALYSIS: 'detailed_analysis',
  STYLE_SEARCH: 'style_search',
  VIRTUAL_TRYON: 'virtual_tryon'
};

// Helper function to generate unique analysis ID
const generateAnalysisId = () => {
  return `analysis_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Create analysis results store
const useAnalysisStore = create(
  persist(
    (set, get) => ({
      // State
      currentAnalysis: {
        id: null,
        photoUri: null,
        photoId: null,
        occasion: 'casual',
        selectedFeature: null,
        status: ANALYSIS_STATUS.IDLE,
        progress: 0,
        startTime: null,
        endTime: null,
        processingTime: null
      },
      
      // Results storage
      results: {
        [RESULT_TYPES.QUICK_SCORE]: null,
        [RESULT_TYPES.DETAILED_ANALYSIS]: null,
        [RESULT_TYPES.STYLE_SEARCH]: null,
        [RESULT_TYPES.VIRTUAL_TRYON]: null
      },
      
      // Analysis history
      history: [],
      
      // UI state
      isAnalyzing: false,
      selectedFeatureType: null,
      showFeatureSelection: false,
      showResults: false,
      error: null,
      
      // Caching
      cache: {}, // Cache for quick access to recent results
      maxHistoryItems: 50,
      maxCacheItems: 20,

      // Actions
      
      // Start new analysis session
      startAnalysisSession: (photoUri, photoId, occasion = 'casual') => {
        const analysisId = generateAnalysisId();
        
        set({
          currentAnalysis: {
            id: analysisId,
            photoUri,
            photoId,
            occasion,
            selectedFeature: null,
            status: ANALYSIS_STATUS.IDLE,
            progress: 0,
            startTime: Date.now(),
            endTime: null,
            processingTime: null
          },
          results: {
            [RESULT_TYPES.QUICK_SCORE]: null,
            [RESULT_TYPES.DETAILED_ANALYSIS]: null,
            [RESULT_TYPES.STYLE_SEARCH]: null,
            [RESULT_TYPES.VIRTUAL_TRYON]: null
          },
          isAnalyzing: false,
          selectedFeatureType: null,
          showFeatureSelection: true,
          showResults: false,
          error: null
        });
        
        Logger.log(`Started analysis session: ${analysisId}`);
        return analysisId;
      },
      
      // Select feature for analysis
      selectFeature: (featureType) => {
        const currentAnalysis = get().currentAnalysis;
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            selectedFeature: featureType
          },
          selectedFeatureType: featureType,
          showFeatureSelection: false
        });
        
        Logger.log(`Selected feature: ${featureType}`);
      },
      
      // Start analysis with selected feature
      startAnalysis: (featureType) => {
        const currentAnalysis = get().currentAnalysis;
        
        if (!currentAnalysis.photoUri) {
          Logger.error('Cannot start analysis without photo');
          return false;
        }
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            selectedFeature: featureType,
            status: ANALYSIS_STATUS.LOADING,
            progress: 0,
            startTime: Date.now()
          },
          isAnalyzing: true,
          selectedFeatureType: featureType,
          error: null
        });
        
        Logger.log(`Started analysis with feature: ${featureType}`);
        return true;
      },
      
      // Update analysis progress
      updateProgress: (progress) => {
        const currentAnalysis = get().currentAnalysis;
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            progress: Math.min(100, Math.max(0, progress))
          }
        });
      },
      
      // Complete analysis with results
      completeAnalysis: (featureType, results, processingTime = null) => {
        const currentAnalysis = get().currentAnalysis;
        const endTime = Date.now();
        const actualProcessingTime = processingTime || (endTime - currentAnalysis.startTime);
        
        // Update current analysis results
        const updatedResults = {
          ...get().results,
          [featureType]: {
            ...results,
            featureType,
            analysisId: currentAnalysis.id,
            timestamp: endTime,
            processingTime: actualProcessingTime,
            photoUri: currentAnalysis.photoUri,
            photoId: currentAnalysis.photoId,
            occasion: currentAnalysis.occasion
          }
        };
        
        // Add to history
        const historyItem = {
          id: currentAnalysis.id,
          featureType,
          photoUri: currentAnalysis.photoUri,
          photoId: currentAnalysis.photoId,
          occasion: currentAnalysis.occasion,
          timestamp: endTime,
          processingTime: actualProcessingTime,
          results: updatedResults[featureType]
        };
        
        const updatedHistory = [historyItem, ...get().history.slice(0, get().maxHistoryItems - 1)];
        
        // Update cache
        const cacheKey = `${currentAnalysis.photoId}_${featureType}`;
        const updatedCache = {
          ...get().cache,
          [cacheKey]: updatedResults[featureType]
        };
        
        // Limit cache size
        const cacheEntries = Object.entries(updatedCache);
        if (cacheEntries.length > get().maxCacheItems) {
          const sortedEntries = cacheEntries.sort((a, b) => b[1].timestamp - a[1].timestamp);
          const trimmedCache = Object.fromEntries(sortedEntries.slice(0, get().maxCacheItems));
          Object.assign(updatedCache, trimmedCache);
        }
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            status: ANALYSIS_STATUS.SUCCESS,
            progress: 100,
            endTime,
            processingTime: actualProcessingTime
          },
          results: updatedResults,
          history: updatedHistory,
          cache: updatedCache,
          isAnalyzing: false,
          showResults: true,
          error: null
        });
        
        Logger.log(`Analysis completed: ${featureType} in ${actualProcessingTime}ms`);
      },
      
      // Handle analysis error
      analysisError: (error, featureType = null) => {
        const currentAnalysis = get().currentAnalysis;
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            status: ANALYSIS_STATUS.ERROR,
            endTime: Date.now()
          },
          isAnalyzing: false,
          error: {
            message: error.message || 'Analysis failed',
            featureType,
            timestamp: Date.now()
          }
        });
        
        Logger.error(`Analysis error for ${featureType}:`, error);
      },
      
      // Cancel current analysis
      cancelAnalysis: () => {
        const currentAnalysis = get().currentAnalysis;
        
        set({
          currentAnalysis: {
            ...currentAnalysis,
            status: ANALYSIS_STATUS.CANCELLED,
            endTime: Date.now()
          },
          isAnalyzing: false,
          error: null
        });
        
        Logger.log('Analysis cancelled by user');
      },
      
      // Get cached result for photo and feature combination
      getCachedResult: (photoId, featureType) => {
        const cacheKey = `${photoId}_${featureType}`;
        return get().cache[cacheKey] || null;
      },
      
      // Get result for specific feature type
      getResult: (featureType) => {
        return get().results[featureType];
      },
      
      // Get all results for current analysis
      getAllResults: () => {
        const results = get().results;
        return Object.entries(results)
          .filter(([_, result]) => result !== null)
          .reduce((acc, [type, result]) => {
            acc[type] = result;
            return acc;
          }, {});
      },
      
      // Check if feature has been analyzed in current session
      hasResult: (featureType) => {
        return get().results[featureType] !== null;
      },
      
      // Get analysis history for specific photo
      getPhotoHistory: (photoId) => {
        return get().history.filter(item => item.photoId === photoId);
      },
      
      // Get analysis history for specific feature type
      getFeatureHistory: (featureType) => {
        return get().history.filter(item => item.featureType === featureType);
      },
      
      // Clear specific result
      clearResult: (featureType) => {
        const updatedResults = {
          ...get().results,
          [featureType]: null
        };
        
        set({ results: updatedResults });
        Logger.log(`Cleared result for: ${featureType}`);
      },
      
      // Clear all results
      clearAllResults: () => {
        set({
          results: {
            [RESULT_TYPES.QUICK_SCORE]: null,
            [RESULT_TYPES.DETAILED_ANALYSIS]: null,
            [RESULT_TYPES.STYLE_SEARCH]: null,
            [RESULT_TYPES.VIRTUAL_TRYON]: null
          }
        });
        Logger.log('Cleared all results');
      },
      
      // Reset analysis session
      resetSession: () => {
        set({
          currentAnalysis: {
            id: null,
            photoUri: null,
            photoId: null,
            occasion: 'casual',
            selectedFeature: null,
            status: ANALYSIS_STATUS.IDLE,
            progress: 0,
            startTime: null,
            endTime: null,
            processingTime: null
          },
          results: {
            [RESULT_TYPES.QUICK_SCORE]: null,
            [RESULT_TYPES.DETAILED_ANALYSIS]: null,
            [RESULT_TYPES.STYLE_SEARCH]: null,
            [RESULT_TYPES.VIRTUAL_TRYON]: null
          },
          isAnalyzing: false,
          selectedFeatureType: null,
          showFeatureSelection: false,
          showResults: false,
          error: null
        });
        Logger.log('Analysis session reset');
      },
      
      // UI state management
      setShowFeatureSelection: (show) => {
        set({ showFeatureSelection: show });
      },
      
      setShowResults: (show) => {
        set({ showResults: show });
      },
      
      // Clear error state
      clearError: () => {
        set({ error: null });
      },
      
      // Get comparison data between quick score and detailed analysis
      getComparisonData: () => {
        const quickResult = get().results[RESULT_TYPES.QUICK_SCORE];
        const detailedResult = get().results[RESULT_TYPES.DETAILED_ANALYSIS];
        
        if (!quickResult || !detailedResult) {
          return null;
        }
        
        return {
          quick: quickResult,
          detailed: detailedResult,
          processingTimeDiff: detailedResult.processingTime - quickResult.processingTime,
          scoreDiff: detailedResult.data?.overall_score - quickResult.data?.overall_score || 0
        };
      },
      
      // Get analysis statistics
      getAnalysisStats: () => {
        const history = get().history;
        const featureCounts = {};
        let totalProcessingTime = 0;
        let totalAnalyses = history.length;
        
        Object.values(RESULT_TYPES).forEach(type => {
          featureCounts[type] = 0;
        });
        
        history.forEach(item => {
          if (featureCounts[item.featureType] !== undefined) {
            featureCounts[item.featureType]++;
          }
          totalProcessingTime += item.processingTime || 0;
        });
        
        return {
          totalAnalyses,
          featureCounts,
          averageProcessingTime: totalAnalyses > 0 ? totalProcessingTime / totalAnalyses : 0,
          mostUsedFeature: Object.entries(featureCounts).reduce((a, b) => 
            featureCounts[a] > featureCounts[b] ? a : b, Object.keys(featureCounts)[0]
          )
        };
      },
      
      // Clear old history items
      clearOldHistory: (daysToKeep = 30) => {
        const cutoffTime = Date.now() - (daysToKeep * 24 * 60 * 60 * 1000);
        const filteredHistory = get().history.filter(item => item.timestamp > cutoffTime);
        
        set({ history: filteredHistory });
        Logger.log(`Cleared history older than ${daysToKeep} days`);
      },
      
      // Export analysis data
      exportAnalysisData: () => {
        const state = get();
        return {
          currentAnalysis: state.currentAnalysis,
          results: state.results,
          history: state.history.slice(0, 10), // Last 10 items
          stats: state.getAnalysisStats()
        };
      }
    }),
    {
      name: 'analysis-storage',
      storage: secureZustandStorage,
      partialize: (state) => ({
        history: state.history.slice(0, state.maxHistoryItems),
        cache: state.cache
      })
    }
  )
);

export default useAnalysisStore;