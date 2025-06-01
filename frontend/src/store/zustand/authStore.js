import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '../../utils/storage';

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
        // Map subscription_type to subscription for frontend compatibility
        const mappedUser = {
          ...userData.user,
          subscription: userData.user?.subscription_type || userData.user?.subscription || 'free'
        };
        
        set({ 
          isLoading: false, 
          isLoggedIn: true, 
          user: mappedUser, 
          token: userData.token, 
          error: null 
        });
      },
      
      loginFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      logout: () => set({ 
        isLoggedIn: false, 
        user: null, 
        token: null 
      }),
      
      registerStart: () => set({ 
        isLoading: true, 
        error: null 
      }),
      
      registerSuccess: (userData) => {
        // Map subscription_type to subscription for frontend compatibility
        const mappedUser = {
          ...userData.user,
          subscription: userData.user?.subscription_type || userData.user?.subscription || 'free'
        };
        
        set({ 
          isLoading: false, 
          isLoggedIn: true, 
          user: mappedUser, 
          token: userData.token, 
          error: null 
        });
      },
      
      registerFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      clearErrors: () => set({ 
        error: null 
      }),
      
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
      storage: zustandStorage,
    }
  )
);

export default useAuthStore;