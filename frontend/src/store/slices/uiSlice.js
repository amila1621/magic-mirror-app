// UI state Redux slice for Fashion Insight App
import { createSlice } from '@reduxjs/toolkit';

// Initial state
const initialState = {
  // Loading states
  isGlobalLoading: false,    // App-wide loading state
  loadingActions: [],        // List of currently loading action types
  
  // Modal states
  activeModals: [],          // Stack of active modals
  
  // Toasts/notifications
  notifications: [],         // List of active notifications
  
  // Navigation state
  previousRoute: null,       // Previous route (for navigation history)
  
  // Camera
  cameraPermissionGranted: null,  // Permission status for camera
  
  // App state
  isOnline: true,            // Network connectivity status
  hasSeenOnboarding: false,  // Whether user has seen onboarding screens
  lastActiveTime: null,      // Timestamp of last user activity
  
  // Subscription promotion
  showPremiumPromotion: false, // Whether to show premium promotion
};

// Helper function to generate a unique ID for notifications
const generateId = () => Math.random().toString(36).substr(2, 9);

// Create the UI slice
const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    // Set global loading state
    setGlobalLoading: (state, action) => {
      state.isGlobalLoading = action.payload;
    },
    
    // Add a loading action
    addLoadingAction: (state, action) => {
      if (!state.loadingActions.includes(action.payload)) {
        state.loadingActions.push(action.payload);
      }
    },
    
    // Remove a loading action
    removeLoadingAction: (state, action) => {
      state.loadingActions = state.loadingActions.filter(
        action => action !== action.payload
      );
    },
    
    // Show a modal
    showModal: (state, action) => {
      state.activeModals.push(action.payload);
    },
    
    // Hide the most recent modal
    hideModal: (state) => {
      state.activeModals.pop();
    },
    
    // Hide a specific modal by ID
    hideModalById: (state, action) => {
      state.activeModals = state.activeModals.filter(
        modal => modal.id !== action.payload
      );
    },
    
    // Clear all modals
    clearAllModals: (state) => {
      state.activeModals = [];
    },
    
    // Add a notification
    addNotification: (state, action) => {
      const notification = {
        id: generateId(),
        duration: 3000, // Default duration in ms
        type: 'info',   // Default type
        ...action.payload,
        timestamp: Date.now(),
      };
      
      state.notifications.push(notification);
    },
    
    // Remove a notification by ID
    removeNotification: (state, action) => {
      state.notifications = state.notifications.filter(
        notification => notification.id !== action.payload
      );
    },
    
    // Clear all notifications
    clearAllNotifications: (state) => {
      state.notifications = [];
    },
    
    // Set the previous route
    setPreviousRoute: (state, action) => {
      state.previousRoute = action.payload;
    },
    
    // Set camera permission status
    setCameraPermission: (state, action) => {
      state.cameraPermissionGranted = action.payload;
    },
    
    // Set online status
    setOnlineStatus: (state, action) => {
      state.isOnline = action.payload;
    },
    
    // Set onboarding status
    setHasSeenOnboarding: (state, action) => {
      state.hasSeenOnboarding = action.payload;
    },
    
    // Update last active time
    updateLastActiveTime: (state) => {
      state.lastActiveTime = Date.now();
    },
    
    // Set premium promotion visibility
    setShowPremiumPromotion: (state, action) => {
      state.showPremiumPromotion = action.payload;
    },
    
    // Reset UI state (typically on logout)
    resetUIState: (state) => {
      return {
        ...initialState,
        // Preserve certain UI state across logins
        cameraPermissionGranted: state.cameraPermissionGranted,
        isOnline: state.isOnline,
        hasSeenOnboarding: state.hasSeenOnboarding,
      };
    },
  },
});

// Export actions
export const {
  setGlobalLoading,
  addLoadingAction,
  removeLoadingAction,
  showModal,
  hideModal,
  hideModalById,
  clearAllModals,
  addNotification,
  removeNotification,
  clearAllNotifications,
  setPreviousRoute,
  setCameraPermission,
  setOnlineStatus,
  setHasSeenOnboarding,
  updateLastActiveTime,
  setShowPremiumPromotion,
  resetUIState,
} = uiSlice.actions;

// Export reducer
export default uiSlice.reducer;