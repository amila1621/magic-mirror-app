// Main Redux store configuration for Fashion Insight App
import { configureStore } from '@reduxjs/toolkit';
import authReducer from './slices/authSlice';
import outfitReducer from './slices/outfitSlice';
import uiReducer from './slices/uiSlice';

// Create the store with all our reducers
const store = configureStore({
  reducer: {
    auth: authReducer,       // Authentication state
    outfit: outfitReducer,   // Outfit analysis state
    ui: uiReducer,           // UI state (loading, modals, etc.)
  },
  // Adding middleware for development tools
  middleware: (getDefaultMiddleware) => getDefaultMiddleware({
    serializableCheck: {
      // Ignore certain paths for non-serializable values (like file objects)
      ignoredActions: ['outfit/analyzeOutfit/pending'],
      ignoredPaths: ['outfit.currentImage'],
    },
  }),
  // Enable Redux DevTools in development
  devTools: __DEV__,
});

// Export the store
export default store;

// Export a type for the complete RootState
export type RootState = ReturnType<typeof store.getState>;

// Export a type for the AppDispatch
export type AppDispatch = typeof store.dispatch;