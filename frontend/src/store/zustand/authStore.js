import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import secureZustandStorage from '../../utils/secureZustandStorage';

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
        console.log('🔵 Auth store loginSuccess called with:', JSON.stringify(userData, null, 2));
        
        // Safely extract user data
        const user = userData?.user || userData || {};
        
        // Map subscription_type to subscription for frontend compatibility
        const mappedUser = {
          ...user,
          subscription: user?.subscription_type || user?.subscription || 'free'
        };
        
        console.log('🔵 Setting auth state: isLoggedIn = true');
        set({ 
          isLoading: false, 
          isLoggedIn: true, 
          user: mappedUser, 
          token: userData?.token, 
          error: null 
        });
        console.log('🔵 Auth state set successfully');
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
          console.error('Error clearing secure storage:', error);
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
        console.log('🔵 Auth store registerSuccess called with:', JSON.stringify(userData, null, 2));
        
        // Safely extract user data
        const user = userData?.user || userData || {};
        
        // Map subscription_type to subscription for frontend compatibility
        const mappedUser = {
          ...user,
          subscription: user?.subscription_type || user?.subscription || 'free'
        };
        
        console.log('🔵 Setting auth state after registration: isLoggedIn = true');
        set({ 
          isLoading: false, 
          isLoggedIn: true, 
          user: mappedUser, 
          token: userData?.token, 
          error: null 
        });
        console.log('🔵 Auth state set successfully after registration');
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
      storage: secureZustandStorage,
    }
  )
);

export default useAuthStore;