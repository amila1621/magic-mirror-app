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
      
      loginSuccess: (userData) => set({ 
        isLoading: false, 
        isLoggedIn: true, 
        user: userData.user, 
        token: userData.token, 
        error: null 
      }),
      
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
      
      registerSuccess: (userData) => set({ 
        isLoading: false, 
        isLoggedIn: true, 
        user: userData.user, 
        token: userData.token, 
        error: null 
      }),
      
      registerFailure: (error) => set({ 
        isLoading: false, 
        error 
      }),
      
      clearErrors: () => set({ 
        error: null 
      }),
      
      updateUser: (userData) => set((state) => ({ 
        user: { ...state.user, ...userData } 
      })),
    }),
    {
      name: 'auth-storage',
      storage: zustandStorage,
    }
  )
);

export default useAuthStore;