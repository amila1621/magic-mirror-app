import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import secureZustandStorage from '../../utils/secureZustandStorage';
import Logger from '../../utils/logger';
import useQuotaStore from './quotaStore';

// Create auth store with persistence
const useAuthStore = create(
  persist(
    (set) => ({
      // State
      isLoggedIn: false,
      user: null,
      token: null,
      isLoading: false,
      error: null,

      // Actions
      loginStart: () => set({ isLoading: true, error: null }),
      
      loginSuccess: (userData) => {
        Logger.auth('Auth store loginSuccess called', userData);
        
        // Safely extract user data
        const user = userData?.user || userData || {};
        
        // Ensure token is a string
        const token = typeof userData?.token === 'string' ? userData.token : null;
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
          error: null
        });
        Logger.debug('Auth state set successfully');

        // Sync subscription tier to quota store
        const tier = user?.is_premium ? 'premium' : 'free';
        useQuotaStore.getState().updateSubscriptionTier(tier);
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
        
        set({ 
          isLoggedIn: false, 
          user: null, 
          token: null 
        });
      },
      
      registerStart: () => set({ 
        isLoading: true, 
        error: null 
      }),
      
      registerSuccess: (userData) => {
        Logger.auth('Auth store registerSuccess called', userData);
        
        // Safely extract user data
        const user = userData?.user || userData || {};
        
        // Ensure token is a string
        const token = typeof userData?.token === 'string' ? userData.token : null;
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
          error: null
        });
        Logger.debug('Auth state set successfully after registration');

        // Sync subscription tier to quota store (new users start on free tier)
        useQuotaStore.getState().updateSubscriptionTier('free');
      },
      
      registerFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      clearErrors: () => set({ 
        error: null 
      }),
      
      updateSubscription: (tier) => {
        set((state) => ({
          user: state.user
            ? { ...state.user, is_premium: tier === 'premium', subscription: tier }
            : state.user
        }));
        useQuotaStore.getState().updateSubscriptionTier(tier);
      },

      setToken: (newToken) => set({ token: newToken }),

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
      onRehydrateStorage: () => (_state, error) => {
        if (error) {
          Logger.error('Auth store rehydration error:', error);
        } else {
          Logger.debug('Auth store rehydrated successfully');
        }
      },
      serialize: (state) => {
        // Ensure token is always a string or null, never an object
        const safeState = {
          ...state.state,
          token: typeof state.state.token === 'string' ? state.state.token : null,
        };
        return JSON.stringify(safeState);
      },
      deserialize: (str) => {
        try {
          const parsed = JSON.parse(str);
          // Sanitize token to ensure it's a string
          if (parsed.token && typeof parsed.token !== 'string') {
            Logger.warn('Token corruption detected, clearing token');
            parsed.token = null;
          }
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