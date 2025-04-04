// Outfit analysis Redux slice for Fashion Insight App
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import outfitApi from '../../api/outfitApi';
import { handleError } from '../../utils/errorHandler';
import { updateUsageStats } from './authSlice';

// Initial state
const initialState = {
  analysisList: [],         // List of past outfit analyses
  currentAnalysis: null,    // Current/most recent analysis results
  currentImage: null,       // Current image being analyzed
  isLoading: false,         // Global loading state for outfit actions
  error: null,              // Last error
  pagination: {             // Pagination for history
    page: 1,
    limit: 10,
    total: 0,
    hasMore: false,
  },
};

// Async thunk for analyzing an outfit
export const analyzeOutfit = createAsyncThunk(
  'outfit/analyzeOutfit',
  async ({ imageUri, options }, { rejectWithValue, dispatch }) => {
    try {
      const response = await outfitApi.analyzeOutfit(imageUri, options);
      
      // If the analysis updates usage stats, update them in auth state
      if (response.usageStats) {
        dispatch(updateUsageStats(response.usageStats));
      }
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Analysis failed');
      }
      
      return response.data;
    } catch (error) {
      // Special handling for subscription limit errors
      if (error.code === 'subscription/limit-reached') {
        // Update usage stats if provided
        if (error.usageStats) {
          dispatch(updateUsageStats(error.usageStats));
        }
      }
      
      handleError(error, 'Outfit Analysis', true);
      return rejectWithValue(error.message || 'Analysis failed');
    }
  }
);

// Async thunk for fetching outfit history
export const fetchOutfitHistory = createAsyncThunk(
  'outfit/fetchHistory',
  async ({ page = 1, limit = 10 }, { rejectWithValue }) => {
    try {
      const response = await outfitApi.getHistory({ page, limit });
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Failed to fetch outfit history');
      }
      
      return {
        analyses: response.data,
        pagination: response.pagination,
      };
    } catch (error) {
      handleError(error, 'Fetch Outfit History', true);
      return rejectWithValue(error.message || 'Failed to fetch outfit history');
    }
  }
);

// Async thunk for fetching outfit details
export const fetchOutfitDetails = createAsyncThunk(
  'outfit/fetchDetails',
  async (outfitId, { rejectWithValue }) => {
    try {
      const response = await outfitApi.getOutfitDetails(outfitId);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Failed to fetch outfit details');
      }
      
      return response.data;
    } catch (error) {
      handleError(error, 'Fetch Outfit Details', true);
      return rejectWithValue(error.message || 'Failed to fetch outfit details');
    }
  }
);

// Async thunk for deleting an outfit analysis
export const deleteOutfitAnalysis = createAsyncThunk(
  'outfit/deleteAnalysis',
  async (outfitId, { rejectWithValue }) => {
    try {
      const response = await outfitApi.deleteOutfit(outfitId);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Failed to delete outfit');
      }
      
      return outfitId;
    } catch (error) {
      handleError(error, 'Delete Outfit', true);
      return rejectWithValue(error.message || 'Failed to delete outfit');
    }
  }
);

// Create the outfit slice
const outfitSlice = createSlice({
  name: 'outfit',
  initialState,
  reducers: {
    // Set the current image to be analyzed
    setCurrentImage: (state, action) => {
      state.currentImage = action.payload;
    },
    
    // Clear the current analysis (e.g., when starting fresh)
    clearCurrentAnalysis: (state) => {
      state.currentAnalysis = null;
      state.currentImage = null;
    },
    
    // Clear any error messages
    clearError: (state) => {
      state.error = null;
    },
    
    // Reset the pagination to initial values
    resetPagination: (state) => {
      state.pagination = initialState.pagination;
    },
  },
  extraReducers: (builder) => {
    // Handle Analyze Outfit
    builder
      .addCase(analyzeOutfit.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(analyzeOutfit.fulfilled, (state, action) => {
        state.isLoading = false;
        state.currentAnalysis = action.payload;
        
        // If this is a new analysis (not a re-analysis), add it to the history
        if (!state.analysisList.some(item => item.id === action.payload.id)) {
          state.analysisList = [action.payload, ...state.analysisList];
        }
      })
      .addCase(analyzeOutfit.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
      
    // Handle Fetch Outfit History
    builder
      .addCase(fetchOutfitHistory.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchOutfitHistory.fulfilled, (state, action) => {
        state.isLoading = false;
        
        // If it's the first page, replace the list; otherwise append
        if (action.meta.arg.page === 1) {
          state.analysisList = action.payload.analyses;
        } else {
          state.analysisList = [...state.analysisList, ...action.payload.analyses];
        }
        
        state.pagination = action.payload.pagination;
      })
      .addCase(fetchOutfitHistory.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
      
    // Handle Fetch Outfit Details
    builder
      .addCase(fetchOutfitDetails.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(fetchOutfitDetails.fulfilled, (state, action) => {
        state.isLoading = false;
        state.currentAnalysis = action.payload;
        
        // Update the item in the list if it exists
        const index = state.analysisList.findIndex(item => item.id === action.payload.id);
        if (index !== -1) {
          state.analysisList[index] = action.payload;
        }
      })
      .addCase(fetchOutfitDetails.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
      
    // Handle Delete Outfit Analysis
    builder
      .addCase(deleteOutfitAnalysis.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(deleteOutfitAnalysis.fulfilled, (state, action) => {
        state.isLoading = false;
        
        // Remove the deleted outfit from the list
        state.analysisList = state.analysisList.filter(
          item => item.id !== action.payload
        );
        
        // Clear current analysis if it was the deleted one
        if (state.currentAnalysis && state.currentAnalysis.id === action.payload) {
          state.currentAnalysis = null;
        }
      })
      .addCase(deleteOutfitAnalysis.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
  },
});

// Export actions
export const {
  setCurrentImage,
  clearCurrentAnalysis,
  clearError,
  resetPagination,
} = outfitSlice.actions;

// Export reducer
export default outfitSlice.reducer;