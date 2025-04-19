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
  // Enable Redux DevTools in development, safely handle __DEV__ for web
  devTools: typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production',
});

// Export the store
export default store;

// Export commented types to avoid JS errors
// export type RootState = ReturnType<typeof store.getState>;
// export type AppDispatch = typeof store.dispatch;