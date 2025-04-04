// Authentication Redux slice for Fashion Insight App
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import authApi from '../../api/authApi';
import userApi from '../../api/userApi';
import { handleError } from '../../utils/errorHandler';

// Initial state for authentication
const initialState = {
  user: null,            // User data when logged in
  isLoading: false,      // Global auth loading state
  error: null,           // Last error that occurred
  isInitialized: false,  // Whether auth has been initialized
};

// Async thunk for initializing authentication
export const initializeAuth = createAsyncThunk(
  'auth/initialize',
  async (_, { rejectWithValue }) => {
    try {
      // Check if user is already logged in
      const { isLoggedIn, user } = await authApi.checkAuth();
      
      if (isLoggedIn && user) {
        // Get fresh user data from the server
        const { user: freshUser } = await userApi.getProfile();
        return freshUser || user;
      }
      
      return null;
    } catch (error) {
      handleError(error, 'Auth Initialization', false);
      return rejectWithValue(error.message || 'Failed to initialize authentication');
    }
  }
);

// Async thunk for user registration
export const registerUser = createAsyncThunk(
  'auth/register',
  async (userData, { rejectWithValue }) => {
    try {
      const response = await authApi.register(userData);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Registration failed');
      }
      
      return response.user;
    } catch (error) {
      handleError(error, 'User Registration', true);
      return rejectWithValue(error.message || 'Registration failed');
    }
  }
);

// Async thunk for user login
export const loginUser = createAsyncThunk(
  'auth/login',
  async (credentials, { rejectWithValue }) => {
    try {
      const response = await authApi.login(credentials);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Login failed');
      }
      
      return response.user;
    } catch (error) {
      handleError(error, 'User Login', true);
      return rejectWithValue(error.message || 'Login failed');
    }
  }
);

// Async thunk for user logout
export const logoutUser = createAsyncThunk(
  'auth/logout',
  async (_, { rejectWithValue }) => {
    try {
      await authApi.logout();
      return null;
    } catch (error) {
      handleError(error, 'User Logout', true);
      return rejectWithValue(error.message || 'Logout failed');
    }
  }
);

// Async thunk for updating user profile
export const updateProfile = createAsyncThunk(
  'auth/updateProfile',
  async (profileData, { rejectWithValue }) => {
    try {
      const response = await userApi.updateProfile(profileData);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Failed to update profile');
      }
      
      return response.user;
    } catch (error) {
      handleError(error, 'Profile Update', true);
      return rejectWithValue(error.message || 'Failed to update profile');
    }
  }
);

// Async thunk for updating user subscription
export const updateSubscription = createAsyncThunk(
  'auth/updateSubscription',
  async (subscriptionData, { rejectWithValue }) => {
    try {
      const response = await userApi.subscribeToPremium(subscriptionData);
      
      if (!response.success) {
        return rejectWithValue(response.message || 'Subscription update failed');
      }
      
      return response.subscription;
    } catch (error) {
      handleError(error, 'Subscription Update', true);
      return rejectWithValue(error.message || 'Subscription update failed');
    }
  }
);

// Create the auth slice
const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // Clear any error messages
    clearError: (state) => {
      state.error = null;
    },
    
    // Update user's usage statistics
    updateUsageStats: (state, action) => {
      if (state.user) {
        state.user.usageStats = action.payload;
      }
    },
  },
  extraReducers: (builder) => {
    // Initialize Auth
    builder
      .addCase(initializeAuth.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(initializeAuth.fulfilled, (state, action) => {
        state.isLoading = false;
        state.user = action.payload;
        state.isInitialized = true;
      })
      .addCase(initializeAuth.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
        state.isInitialized = true;
      });
    
    // Register User
    builder
      .addCase(registerUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.user = action.payload;
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
      
    // Login User
    builder
      .addCase(loginUser.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.isLoading = false;
        state.user = action.payload;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
    
    // Logout User
    builder
      .addCase(logoutUser.pending, (state) => {
        state.isLoading = true;
      })
      .addCase(logoutUser.fulfilled, (state) => {
        // Reset to initial state, but keep isInitialized true
        return { ...initialState, isInitialized: true };
      })
      .addCase(logoutUser.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
        // Even if server logout failed, clear user data
        state.user = null;
      });
      
    // Update Profile
    builder
      .addCase(updateProfile.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(updateProfile.fulfilled, (state, action) => {
        state.isLoading = false;
        state.user = action.payload;
      })
      .addCase(updateProfile.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
      
    // Update Subscription
    builder
      .addCase(updateSubscription.pending, (state) => {
        state.isLoading = true;
        state.error = null;
      })
      .addCase(updateSubscription.fulfilled, (state, action) => {
        state.isLoading = false;
        if (state.user) {
          state.user.subscription = action.payload;
        }
      })
      .addCase(updateSubscription.rejected, (state, action) => {
        state.isLoading = false;
        state.error = action.payload;
      });
  },
});

// Export actions
export const { clearError, updateUsageStats } = authSlice.actions;

// Export reducer
export default authSlice.reducer;