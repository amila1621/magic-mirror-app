// General Fashion Insights Service - Backend Only
import apiClient from '../api/apiClient';
import useAuthStore from '../store/zustand/authStore';

/**
 * Fetch real fashion insights from backend API only
 */
export const fetchInsightsFromBackend = async (userProfile = null) => {
  try {
    const authToken = useAuthStore.getState().token;
    
    const response = await apiClient.get('/insights/fashion-insights', {
      params: { include_personal: true },
      headers: {
        'Authorization': `Bearer ${authToken}`
      }
    });
    
    return {
      success: true,
      insights: response.data.insights || [],
      generated_at: response.data.generated_at,
      season: response.data.season,
      source: 'backend'
    };
  } catch (error) {
    console.error('Error fetching insights from backend:', error);
    return {
      success: false,
      insights: [],
      error: error.message
    };
  }
};

/**
 * Main function to generate all general insights from backend only
 */
export const generateGeneralInsights = async (userProfile = null) => {
  try {
    console.log('Fetching insights from backend...');
    const result = await fetchInsightsFromBackend(userProfile);
    
    if (result.success && result.insights && result.insights.length > 0) {
      return {
        success: true,
        insights: result.insights,
        generated_at: result.generated_at,
        source: 'backend'
      };
    } else {
      // No data from backend
      console.warn('No insights available from backend');
      return {
        success: false,
        insights: [],
        generated_at: new Date().toISOString(),
        source: 'backend',
        error: 'No insights available'
      };
    }
  } catch (error) {
    console.error('Error generating general insights:', error);
    return {
      success: false,
      insights: [],
      generated_at: new Date().toISOString(),
      error: error.message
    };
  }
};

export default {
  generateGeneralInsights,
  fetchInsightsFromBackend
};
