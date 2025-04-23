import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '../../utils/storage';

const useInsightsStore = create(
  persist(
    (set, get) => ({
      // State
      insights: [],
      currentInsight: null,
      isLoading: false,
      error: null,
      user: null, // Adding user property
      
      // Actions
      setCurrentInsight: (insight) => set({ currentInsight: insight }),
      
      addInsight: (insight) => set((state) => ({ 
        insights: [insight, ...state.insights] 
      })),
      
      removeInsight: (insightId) => set((state) => ({ 
        insights: state.insights.filter(insight => insight.id !== insightId) 
      })),
      
      updateInsight: (insightId, updates) => set((state) => ({
        insights: state.insights.map(insight => 
          insight.id === insightId ? { ...insight, ...updates } : insight
        )
      })),
      
      setUser: (user) => set({ user }), // Add setUser action
      
      setLoading: (isLoading) => set({ isLoading }),
      
      setError: (error) => set({ error }),
      
      clearError: () => set({ error: null }),
    }),
    {
      name: 'insights-storage',
      storage: zustandStorage,
    }
  )
);

export default useInsightsStore;