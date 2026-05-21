import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '../../utils/storage';

const useStreakStore = create(
  persist(
    (set) => ({
      currentStreak: 0,
      longestStreak: 0,
      totalAnalyses: 0,
      isNewMilestone: false,
      milestoneValue: null,

      setStreakData: (data) => set({
        currentStreak: data.current_streak || 0,
        longestStreak: data.longest_streak || 0,
        totalAnalyses: data.total_analyses || 0,
        isNewMilestone: data.is_new_milestone || false,
        milestoneValue: data.milestone_value || null,
      }),

      clearMilestone: () => set({ isNewMilestone: false, milestoneValue: null }),
    }),
    {
      name: 'streak-storage',
      storage: zustandStorage,
    }
  )
);

export default useStreakStore;
