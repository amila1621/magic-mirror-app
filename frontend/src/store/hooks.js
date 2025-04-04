// Redux hooks for Fashion Insight App
import { useDispatch, useSelector } from 'react-redux';
import type { TypedUseSelectorHook } from 'react-redux';
import type { RootState, AppDispatch } from './store';

// Use these typed hooks throughout the app instead of plain `useDispatch` and `useSelector`
// This ensures proper TypeScript typing for Redux state and dispatch

// Typed version of useDispatch
export const useAppDispatch: () => AppDispatch = useDispatch;

// Typed version of useSelector
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

/**
 * Custom hook to access authentication state
 * Provides convenient access to auth-related state and derived values
 */
export const useAuthState = () => {
  const auth = useAppSelector((state) => state.auth);
  
  // Derive additional values from the auth state
  return {
    ...auth,
    isAuthenticated: !!auth.user,
    isPremium: auth.user?.subscription?.tier === 'PREMIUM',
    hasReachedLimit: auth.user?.usageStats?.hasReachedDailyLimit || false,
  };
};

/**
 * Custom hook to access outfit analysis state
 * Provides convenient access to outfit-related state
 */
export const useOutfitState = () => {
  return useAppSelector((state) => state.outfit);
};

/**
 * Custom hook to access UI state
 * Provides convenient access to UI-related state
 */
export const useUIState = () => {
  return useAppSelector((state) => state.ui);
};

/**
 * Custom hook that returns the loading state for a specific action
 * @param {string} actionType - The action type to check for loading state
 * @returns {boolean} - Whether the action is currently loading
 */
export const useActionLoading = (actionType) => {
  const ui = useAppSelector((state) => state.ui);
  return ui.loadingActions.includes(actionType);
};