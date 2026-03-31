import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import secureZustandStorage from '../../utils/secureZustandStorage';
import Logger from '../../utils/logger';
import MultiAIAnalysisApi from '../../api/multiAIAnalysisApi';

// Feature types and their properties
export const FEATURE_TYPES = {
  QUICK_SCORE: {
    id: 'quick_score',
    name: 'Quick Score',
    icon: '⚡',
    description: 'Instant outfit rating and basic tips',
    processingTime: '~1 sec',
    defaultLimit: 20,
    period: 'daily',
    tier: 'free'
  },
  DETAILED_ANALYSIS: {
    id: 'detailed_analysis',
    name: 'Detailed Analysis',
    icon: '📝',
    description: 'AI stylist insights and recommendations',
    processingTime: '~4 sec',
    defaultLimit: 10,
    period: 'monthly',
    tier: 'free'
  },
  STYLE_SEARCH: {
    id: 'style_search',
    name: 'Style Search',
    icon: '🔍',
    description: 'Find similar outfits and inspiration',
    processingTime: '~2 sec',
    defaultLimit: 20,
    period: 'daily',
    tier: 'free'
  },
  VIRTUAL_TRYON: {
    id: 'virtual_tryon',
    name: 'Virtual Try-On',
    icon: '👗',
    description: 'See how items look on you',
    processingTime: '~15 sec',
    defaultLimit: 0,
    period: 'monthly',
    tier: 'premium'
  }
};

// Helper function to get feature type by ID
export const getFeatureType = (featureId) => {
  return Object.values(FEATURE_TYPES).find(feature => feature.id === featureId);
};

// Helper function to get features by tier
export const getFeaturesByTier = (tier) => {
  return Object.values(FEATURE_TYPES).filter(feature => feature.tier === tier);
};

// Create quota tracking store
const useQuotaStore = create(
  persist(
    (set, get) => ({
      // State
      quotas: {
        quick_score: { used: 0, limit: 20, period: 'daily', resetAt: null },
        detailed_analysis: { used: 0, limit: 10, period: 'monthly', resetAt: null },
        style_search: { used: 0, limit: 20, period: 'daily', resetAt: null },
        virtual_tryon: { used: 0, limit: 0, period: 'monthly', resetAt: null }
      },
      isLoading: false,
      lastUpdated: null,
      error: null,
      subscriptionTier: 'free', // 'free' or 'premium'

      // Actions
      
      // Initialize quotas from API
      initializeQuotas: async () => {
        set({ isLoading: true, error: null });
        try {
          Logger.log('Initializing quotas from API...');
          const statusData = await MultiAIAnalysisApi.getQuotaStatus();
          // Backend returns { quotas: [...], user_id, ... } — convert array to keyed object
          const quotasArray = statusData?.quotas || [];

          const updatedQuotas = { ...get().quotas };
          for (const apiData of quotasArray) {
            const featureId = apiData.feature_type;
            const featureInfo = getFeatureType(featureId);
            if (!featureId) continue;

            const nextResetMs = apiData.next_reset
              ? new Date(apiData.next_reset).getTime()
              : get().calculateResetTime(featureInfo?.period || 'daily');

            updatedQuotas[featureId] = {
              used: apiData.used_count ?? updatedQuotas[featureId]?.used ?? 0,
              limit: apiData.quota_limit ?? featureInfo?.defaultLimit ?? updatedQuotas[featureId]?.limit ?? 0,
              period: apiData.reset_period ?? featureInfo?.period ?? 'daily',
              resetAt: nextResetMs
            };
          }

          // Re-apply tier limits after fetch so DB stale values never override the correct tier limits
          const isPremium = get().subscriptionTier === 'premium';
          const tierLimits = isPremium
            ? { quick_score: 999, detailed_analysis: 999, style_search: 999, virtual_tryon: 10 }
            : { quick_score: 20, detailed_analysis: 10, style_search: 20, virtual_tryon: 0 };
          for (const featureId of Object.keys(updatedQuotas)) {
            if (tierLimits[featureId] !== undefined) {
              updatedQuotas[featureId] = { ...updatedQuotas[featureId], limit: tierLimits[featureId] };
            }
          }

          set({
            quotas: updatedQuotas,
            isLoading: false,
            lastUpdated: Date.now()
          });

          Logger.log('Quotas initialized successfully:', updatedQuotas);
        } catch (error) {
          Logger.error('Failed to initialize quotas:', error);
          set({
            error: error.message,
            isLoading: false
          });
        }
      },

      // Check if feature is available (quota not exceeded)
      // Pure read — no set() calls. Expired quotas are treated as fully reset.
      isFeatureAvailable: (featureId) => {
        const quota = get().quotas[featureId];
        if (!quota) return false;

        const now = Date.now();
        if (quota.resetAt && now >= quota.resetAt) {
          return true; // period has reset — full quota available
        }

        return quota.used < quota.limit;
      },

      // Get remaining quota for a feature
      // Pure read — no set() calls. Expired quotas are treated as fully reset.
      getRemainingQuota: (featureId) => {
        const quota = get().quotas[featureId];
        if (!quota) return 0;

        const now = Date.now();
        if (quota.resetAt && now >= quota.resetAt) {
          return quota.limit; // period has reset — return full limit
        }

        return Math.max(0, quota.limit - quota.used);
      },

      // Use quota for a feature
      useQuota: (featureId, amount = 1) => {
        const currentQuotas = get().quotas;
        const quota = currentQuotas[featureId];
        
        if (!quota) {
          Logger.warn(`No quota found for feature: ${featureId}`);
          return false;
        }

        // Check if quota period has reset
        const now = Date.now();
        if (quota.resetAt && now >= quota.resetAt) {
          get().resetQuota(featureId);
          quota.used = 0; // Reset after period expired
        }

        if (quota.used + amount > quota.limit) {
          Logger.warn(`Quota exceeded for feature: ${featureId}`);
          return false;
        }

        const updatedQuotas = {
          ...currentQuotas,
          [featureId]: {
            ...quota,
            used: quota.used + amount
          }
        };

        set({ quotas: updatedQuotas });
        Logger.log(`Quota used for ${featureId}: ${quota.used + amount}/${quota.limit}`);
        return true;
      },

      // Reset quota for a feature
      resetQuota: (featureId) => {
        const currentQuotas = get().quotas;
        const featureInfo = getFeatureType(featureId);
        
        if (!featureInfo) {
          Logger.warn(`Unknown feature type: ${featureId}`);
          return;
        }

        const updatedQuotas = {
          ...currentQuotas,
          [featureId]: {
            ...currentQuotas[featureId],
            used: 0,
            resetAt: get().calculateResetTime(featureInfo.period)
          }
        };

        set({ quotas: updatedQuotas });
        Logger.log(`Quota reset for ${featureId}`);
      },

      // Calculate next reset time based on period
      calculateResetTime: (period) => {
        const now = new Date();
        if (period === 'daily') {
          // Reset at midnight
          const tomorrow = new Date(now);
          tomorrow.setDate(tomorrow.getDate() + 1);
          tomorrow.setHours(0, 0, 0, 0);
          return tomorrow.getTime();
        } else if (period === 'monthly') {
          // Reset at the start of next month
          const nextMonth = new Date(now);
          nextMonth.setMonth(nextMonth.getMonth() + 1);
          nextMonth.setDate(1);
          nextMonth.setHours(0, 0, 0, 0);
          return nextMonth.getTime();
        }
        // Default to daily if unknown period
        const tomorrow = new Date(now);
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(0, 0, 0, 0);
        return tomorrow.getTime();
      },

      // Get formatted time until quota reset
      getTimeUntilReset: (featureId) => {
        const quota = get().quotas[featureId];
        if (!quota?.resetAt) return null;

        const now = Date.now();
        const timeLeft = quota.resetAt - now;
        
        if (timeLeft <= 0) {
          return 'Available now';
        }

        const hours = Math.floor(timeLeft / (1000 * 60 * 60));
        const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));

        if (hours >= 24) {
          const days = Math.floor(hours / 24);
          return `${days} day${days !== 1 ? 's' : ''}`;
        } else if (hours > 0) {
          return `${hours}h ${minutes}m`;
        } else {
          return `${minutes}m`;
        }
      },

      // Get quota progress percentage (0-100)
      getQuotaProgress: (featureId) => {
        const quota = get().quotas[featureId];
        if (!quota || quota.limit === 0) return 0;
        
        // Check if quota period has reset
        const now = Date.now();
        if (quota.resetAt && now >= quota.resetAt) {
          return 0; // Progress is 0% after reset
        }
        
        return Math.min(100, (quota.used / quota.limit) * 100);
      },

      // Check if user has premium subscription
      isPremiumUser: () => {
        const subscriptionTier = get().subscriptionTier;
        return subscriptionTier === 'premium';
      },

      // Reset all used counts to zero (called on logout)
      resetUsedCounts: () => {
        const currentQuotas = get().quotas;
        const updatedQuotas = {};
        for (const [featureId, quota] of Object.entries(currentQuotas)) {
          updatedQuotas[featureId] = { ...quota, used: 0, resetAt: null };
        }
        set({ quotas: updatedQuotas });
      },

      // Update subscription tier
      updateSubscriptionTier: (tier) => {
        set({ subscriptionTier: tier });
        Logger.log(`Subscription tier updated to: ${tier}`);

        if (tier === 'premium') {
          get().upgradeQuotaLimits();
        } else {
          get().resetQuotaLimitsToFree();
        }
      },

      // Reset quota limits to free tier defaults
      resetQuotaLimitsToFree: () => {
        const freeLimits = {
          quick_score: 20,
          detailed_analysis: 10,
          style_search: 20,
          virtual_tryon: 0,
        };
        const currentQuotas = get().quotas;
        const updatedQuotas = {};
        for (const [featureId, quota] of Object.entries(currentQuotas)) {
          updatedQuotas[featureId] = {
            ...quota,
            limit: freeLimits[featureId] ?? quota.limit,
          };
        }
        set({ quotas: updatedQuotas });
        Logger.log('Quota limits reset to free tier');
      },

      // Upgrade quota limits for premium users
      upgradeQuotaLimits: () => {
        const currentQuotas = get().quotas;
        const premiumLimits = {
          quick_score: 999,
          detailed_analysis: 999,
          style_search: 999,
          virtual_tryon: 10
        };

        const updatedQuotas = {};
        for (const [featureId, quota] of Object.entries(currentQuotas)) {
          updatedQuotas[featureId] = {
            ...quota,
            limit: premiumLimits[featureId] || quota.limit
          };
        }

        set({ quotas: updatedQuotas });
        Logger.log('Quota limits upgraded for premium user');
      },

      // Refresh quotas from server
      refreshQuotas: async () => {
        await get().initializeQuotas();
        // Re-apply tier limits after fetch, in case DB values are stale
        if (get().subscriptionTier === 'premium') {
          get().upgradeQuotaLimits();
        } else {
          get().resetQuotaLimitsToFree();
        }
      },

      // Clear error state
      clearError: () => {
        set({ error: null });
      },

      // Get all available features for current subscription
      getAvailableFeatures: () => {
        const isPremium = get().isPremiumUser();
        return Object.values(FEATURE_TYPES).filter(feature => 
          feature.tier === 'free' || (feature.tier === 'premium' && isPremium)
        );
      },

      // Get locked features for current subscription
      getLockedFeatures: () => {
        const isPremium = get().isPremiumUser();
        if (isPremium) return [];
        
        return Object.values(FEATURE_TYPES).filter(feature => 
          feature.tier === 'premium'
        );
      },

      // Check if feature requires subscription upgrade
      requiresUpgrade: (featureId) => {
        const featureInfo = getFeatureType(featureId);
        if (!featureInfo) return false;
        
        const isPremium = get().isPremiumUser();
        return featureInfo.tier === 'premium' && !isPremium;
      },

      // Get quota summary for all features
      getQuotaSummary: () => {
        const quotas = get().quotas;
        const summary = {};
        
        for (const [featureId, quota] of Object.entries(quotas)) {
          const featureInfo = getFeatureType(featureId);
          summary[featureId] = {
            ...featureInfo,
            ...quota,
            remaining: get().getRemainingQuota(featureId),
            progress: get().getQuotaProgress(featureId),
            available: get().isFeatureAvailable(featureId),
            timeUntilReset: get().getTimeUntilReset(featureId),
            requiresUpgrade: get().requiresUpgrade(featureId)
          };
        }
        
        return summary;
      }
    }),
    {
      name: 'quota-storage',
      storage: secureZustandStorage,
      partialize: (state) => ({
        quotas: state.quotas,
        subscriptionTier: state.subscriptionTier,
        lastUpdated: state.lastUpdated
      })
    }
  )
);

export default useQuotaStore;