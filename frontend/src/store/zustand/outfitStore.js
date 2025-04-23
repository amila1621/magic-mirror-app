import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '../../utils/storage';

const useOutfitStore = create(
  persist(
    (set, get) => ({
      // State
      outfits: [],
      savedOutfits: [],
      isLoading: false,
      error: null,
      
      // Actions
      addOutfit: (outfit) => set((state) => ({ 
        outfits: [outfit, ...state.outfits] 
      })),
      
      saveOutfit: (outfit) => set((state) => ({ 
        savedOutfits: [outfit, ...state.savedOutfits] 
      })),
      
      removeOutfit: (outfitId) => set((state) => ({ 
        outfits: state.outfits.filter(outfit => outfit.id !== outfitId) 
      })),
      
      removeSavedOutfit: (outfitId) => set((state) => ({ 
        savedOutfits: state.savedOutfits.filter(outfit => outfit.id !== outfitId) 
      })),
      
      updateOutfit: (outfitId, updates) => set((state) => ({
        outfits: state.outfits.map(outfit => 
          outfit.id === outfitId ? { ...outfit, ...updates } : outfit
        )
      })),
      
      setLoading: (isLoading) => set({ isLoading }),
      
      setError: (error) => set({ error }),
      
      clearError: () => set({ error: null }),
    }),
    {
      name: 'outfit-storage',
      storage: zustandStorage,
    }
  )
);

export default useOutfitStore;