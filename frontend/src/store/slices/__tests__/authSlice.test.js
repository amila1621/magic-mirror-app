// frontend/src/store/slices/__tests__/authSlice.test.js
import authReducer, { 
    clearError, 
    updateUsageStats
  } from '../authSlice';
  
  describe('Auth Slice', () => {
    // Test initial state
    test('should return the initial state', () => {
      const initialState = {
        user: null,
        isLoading: false,
        error: null,
        isInitialized: false,
      };
      
      expect(authReducer(undefined, { type: undefined })).toEqual(initialState);
    });
  
    // Test clearError reducer
    test('should clear error when clearError action is dispatched', () => {
      const initialState = {
        user: null,
        isLoading: false,
        error: 'Some error',
        isInitialized: true,
      };
      
      expect(authReducer(initialState, clearError())).toEqual({
        ...initialState,
        error: null,
      });
    });
  
    // Test updateUsageStats reducer
    test('should update usage stats when updateUsageStats action is dispatched', () => {
      const initialState = {
        user: {
          id: '123',
          name: 'Test User',
          usageStats: {
            analysisCount: 0,
            hasReachedDailyLimit: false,
          },
        },
        isLoading: false,
        error: null,
        isInitialized: true,
      };
      
      const newStats = {
        analysisCount: 1,
        hasReachedDailyLimit: true,
      };
      
      expect(authReducer(initialState, updateUsageStats(newStats))).toEqual({
        ...initialState,
        user: {
          ...initialState.user,
          usageStats: newStats,
        },
      });
    });
  });