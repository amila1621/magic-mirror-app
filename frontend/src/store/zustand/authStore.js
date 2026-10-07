import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import secureZustandStorage from '../../utils/secureZustandStorage';
import Logger from '../../utils/logger';
import useQuotaStore from './quotaStore';
import Purchases from 'react-native-purchases';
import i18n from '../../i18n';

// Create auth store with persistence
const useAuthStore = create(
  persist(
    (set) => ({
      // State
      isLoggedIn: false,
      user: null,
      token: null,
      refreshToken: null,
      isLoading: false,
      error: null,
      language: 'en',

      // Actions
      loginStart: () => set({ isLoading: true, error: null }),
      
      loginSuccess: (userData) => {
        Logger.auth('Auth store loginSuccess called', userData);

        // Safely extract user data
        const user = userData?.user || userData || {};

        // Ensure tokens are strings
        const token = typeof userData?.token === 'string' ? userData.token : null;
        const refreshToken = typeof userData?.refreshToken === 'string' ? userData.refreshToken : null;
        if (!token) {
          Logger.warn('Token is missing or not a string in loginSuccess');
        }

        const mappedUser = {
          ...user,
          subscription: user?.is_premium ? 'premium' : 'free',
        };

        Logger.debug('Setting auth state: isLoggedIn = true');
        set({
          isLoading: false,
          isLoggedIn: true,
          user: mappedUser,
          token: token,
          refreshToken: refreshToken,
          error: null
        });
        Logger.debug('Auth state set successfully');

        // Sync subscription tier to quota store
        const tier = user?.is_premium ? 'premium' : 'free';
        useQuotaStore.getState().updateSubscriptionTier(tier);

        if (mappedUser?.id) {
          Purchases.logIn(String(mappedUser.id)).catch(() => {});
        }
      },

      loginFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      logout: async () => {
        // Clear secure storage
        try {
          await secureZustandStorage.removeItem('auth-storage');
        } catch (error) {
          Logger.error('Error clearing secure storage:', error);
        }
        // Clear onboarding flag so each new user on this device sees the welcome slider
        try {
          await AsyncStorage.removeItem('has_seen_onboarding');
        } catch (error) {
          Logger.error('Error clearing onboarding flag:', error);
        }
        // Clear quota status cache so the next user gets a fresh API response
        try {
          await AsyncStorage.removeItem('quota_status_cache');
        } catch (error) {
          Logger.error('Error clearing quota cache:', error);
        }

        // Reset quota store fully so it doesn't bleed into the next user's session
        useQuotaStore.getState().resetUsedCounts();
        useQuotaStore.getState().updateSubscriptionTier('free');

        set({
          isLoggedIn: false,
          user: null,
          token: null,
          refreshToken: null,
        });

        Purchases.logOut().catch(() => {});
      },
      
      registerStart: () => set({ 
        isLoading: true, 
        error: null 
      }),
      
      registerSuccess: (userData) => {
        Logger.auth('Auth store registerSuccess called', userData);

        // Safely extract user data
        const user = userData?.user || userData || {};

        // Ensure tokens are strings
        const token = typeof userData?.token === 'string' ? userData.token : null;
        const refreshToken = typeof userData?.refreshToken === 'string' ? userData.refreshToken : null;
        if (!token) {
          Logger.warn('Token is missing or not a string in registerSuccess');
        }

        const mappedUser = {
          ...user,
          subscription: user?.is_premium ? 'premium' : 'free',
        };

        Logger.debug('Setting auth state after registration: isLoggedIn = true');
        set({
          isLoading: false,
          isLoggedIn: true,
          user: mappedUser,
          token: token,
          refreshToken: refreshToken,
          error: null
        });
        Logger.debug('Auth state set successfully after registration');

        // Sync subscription tier to quota store (new users start on free tier)
        useQuotaStore.getState().updateSubscriptionTier('free');

        if (mappedUser?.id) {
          Purchases.logIn(String(mappedUser.id)).catch(() => {});
        }
      },
      
      registerFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      clearErrors: () => set({
        error: null
      }),

      clearLoading: () => set({ isLoading: false }),
      
      updateSubscription: (tier) => {
        set((state) => ({
          user: state.user
            ? { ...state.user, is_premium: tier === 'premium', subscription: tier }
            : state.user
        }));
        useQuotaStore.getState().updateSubscriptionTier(tier);
      },

      setLanguage: (lang) => {
        i18n.changeLanguage(lang);
        set({ language: lang });
      },

      setToken: (newToken) => set({ token: newToken }),
      setRefreshToken: (newRefreshToken) => set({ refreshToken: newRefreshToken }),
      setUser: (userData) => set({ user: userData }),

      updateUser: (userData) => set((state) => {
        // Map subscription_type to subscription for frontend compatibility
        const mappedUserData = {
          ...userData,
          subscription: userData.subscription_type || userData.subscription || state.user?.subscription || 'free'
        };
        
        return {
          user: { ...state.user, ...mappedUserData }
        };
      }),
    }),
    {
      name: 'auth-storage',
      storage: secureZustandStorage,
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          Logger.error('Auth store rehydration error:', error);
        } else {
          Logger.debug('Auth store rehydrated successfully');
          if (state) {
            state.isLoading = false;
            state.error = null;
            if (state.language) {
              i18n.changeLanguage(state.language);
            }
          }
        }
      },
      serialize: (state) => {
        // Only persist auth state — exclude transient UI state (isLoading, error)
        const { isLoading, error, ...persistable } = state.state;
        const safeState = {
          ...persistable,
          token: typeof persistable.token === 'string' ? persistable.token : null,
          refreshToken: typeof persistable.refreshToken === 'string' ? persistable.refreshToken : null,
        };
        return JSON.stringify(safeState);
      },
      deserialize: (str) => {
        try {
          const parsed = JSON.parse(str);
          // Sanitize tokens to ensure they're strings
          if (parsed.token && typeof parsed.token !== 'string') {
            Logger.warn('Token corruption detected, clearing token');
            parsed.token = null;
          }
          if (parsed.refreshToken && typeof parsed.refreshToken !== 'string') {
            parsed.refreshToken = null;
          }
          // Always start fresh with no loading/error state
          parsed.isLoading = false;
          parsed.error = null;
          return { state: parsed, version: 0 };
        } catch (error) {
          Logger.error('Error deserializing auth state:', error);
          return { state: {}, version: 0 };
        }
      },
    }
  )
);

export default useAuthStore;