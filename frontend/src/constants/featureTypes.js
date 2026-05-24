export const FEATURE_TYPES = {
  QUICK_SCORE: {
    id: 'quick_score',
    name: 'Quick Score',
    icon: 'flash',
    description: 'Instant outfit rating and basic tips',
    processingTime: '~1 sec',
    defaultLimit: 20,
    period: 'daily',
    tier: 'free',
  },
  DETAILED_ANALYSIS: {
    id: 'detailed_analysis',
    name: 'Detailed Analysis',
    icon: 'clipboard-text-outline',
    description: 'AI stylist insights and recommendations',
    processingTime: '~4 sec',
    defaultLimit: 10,
    period: 'monthly',
    tier: 'free',
  },
  STYLE_SEARCH: {
    id: 'style_search',
    name: 'Style Search',
    icon: 'image-search-outline',
    description: 'Find similar outfits and inspiration',
    processingTime: '~2 sec',
    defaultLimit: 20,
    period: 'daily',
    tier: 'free',
  },
  VIRTUAL_TRYON: {
    id: 'virtual_tryon',
    name: 'Virtual Try-On',
    icon: 'hanger',
    description: 'See how items look on you',
    processingTime: '~15 sec',
    defaultLimit: 0,
    period: 'monthly',
    tier: 'premium',
  },
};

export const getFeatureById = (id) =>
  Object.values(FEATURE_TYPES).find(f => f.id === id) ?? null;
