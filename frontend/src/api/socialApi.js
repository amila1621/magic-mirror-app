import apiClient from './apiClient';

// Social API service
const socialApi = {
  // Get social feed
  getFeed: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/feed?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get social feed error:', error);
      throw error;
    }
  },

  // Get user's followers
  getFollowers: async (userId, page = 1, limit = 20) => {
    try {
      const endpoint = userId ? `/social/users/${userId}/followers` : '/social/followers';
      const response = await apiClient.get(`${endpoint}?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get followers error:', error);
      throw error;
    }
  },

  // Get user's following
  getFollowing: async (userId, page = 1, limit = 20) => {
    try {
      const endpoint = userId ? `/social/users/${userId}/following` : '/social/following';
      const response = await apiClient.get(`${endpoint}?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get following error:', error);
      throw error;
    }
  },

  // Follow user
  followUser: async (userId) => {
    try {
      const response = await apiClient.post(`/social/users/${userId}/follow`);
      return response;
    } catch (error) {
      console.error('Follow user error:', error);
      throw error;
    }
  },

  // Unfollow user
  unfollowUser: async (userId) => {
    try {
      const response = await apiClient.delete(`/social/users/${userId}/follow`);
      return response;
    } catch (error) {
      console.error('Unfollow user error:', error);
      throw error;
    }
  },

  // Like outfit
  likeOutfit: async (outfitId) => {
    try {
      const response = await apiClient.post(`/social/outfits/${outfitId}/like`);
      return response;
    } catch (error) {
      console.error('Like outfit error:', error);
      throw error;
    }
  },

  // Unlike outfit
  unlikeOutfit: async (outfitId) => {
    try {
      const response = await apiClient.delete(`/social/outfits/${outfitId}/like`);
      return response;
    } catch (error) {
      console.error('Unlike outfit error:', error);
      throw error;
    }
  },

  // Comment on outfit
  commentOnOutfit: async (outfitId, commentData) => {
    try {
      const response = await apiClient.post(`/social/outfits/${outfitId}/comments`, commentData);
      return response;
    } catch (error) {
      console.error('Comment on outfit error:', error);
      throw error;
    }
  },

  // Get outfit comments
  getOutfitComments: async (outfitId, page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/outfits/${outfitId}/comments?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get outfit comments error:', error);
      throw error;
    }
  },

  // Update comment
  updateComment: async (commentId, commentData) => {
    try {
      const response = await apiClient.put(`/social/comments/${commentId}`, commentData);
      return response;
    } catch (error) {
      console.error('Update comment error:', error);
      throw error;
    }
  },

  // Delete comment
  deleteComment: async (commentId) => {
    try {
      const response = await apiClient.delete(`/social/comments/${commentId}`);
      return response;
    } catch (error) {
      console.error('Delete comment error:', error);
      throw error;
    }
  },

  // Share outfit
  shareOutfit: async (outfitId, shareData) => {
    try {
      const response = await apiClient.post(`/social/outfits/${outfitId}/share`, shareData);
      return response;
    } catch (error) {
      console.error('Share outfit error:', error);
      throw error;
    }
  },

  // Get outfit shares
  getOutfitShares: async (outfitId, page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/outfits/${outfitId}/shares?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get outfit shares error:', error);
      throw error;
    }
  },

  // Search users
  searchUsers: async (query, page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/users/search?q=${encodeURIComponent(query)}&page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Search users error:', error);
      throw error;
    }
  },

  // Get user's social profile
  getUserProfile: async (userId) => {
    try {
      const response = await apiClient.get(`/social/users/${userId}/profile`);
      return response;
    } catch (error) {
      console.error('Get user profile error:', error);
      throw error;
    }
  },

  // Get trending outfits
  getTrendingOutfits: async (category = 'all', timeframe = 'week') => {
    try {
      const response = await apiClient.get(`/social/trending?category=${category}&timeframe=${timeframe}`);
      return response;
    } catch (error) {
      console.error('Get trending outfits error:', error);
      throw error;
    }
  },

  // Get popular styles
  getPopularStyles: async (period = 'month') => {
    try {
      const response = await apiClient.get(`/social/popular-styles?period=${period}`);
      return response;
    } catch (error) {
      console.error('Get popular styles error:', error);
      throw error;
    }
  },

  // Report content
  reportContent: async (contentType, contentId, reportData) => {
    try {
      const response = await apiClient.post(`/social/report/${contentType}/${contentId}`, reportData);
      return response;
    } catch (error) {
      console.error('Report content error:', error);
      throw error;
    }
  },

  // Block user
  blockUser: async (userId) => {
    try {
      const response = await apiClient.post(`/social/users/${userId}/block`);
      return response;
    } catch (error) {
      console.error('Block user error:', error);
      throw error;
    }
  },

  // Unblock user
  unblockUser: async (userId) => {
    try {
      const response = await apiClient.delete(`/social/users/${userId}/block`);
      return response;
    } catch (error) {
      console.error('Unblock user error:', error);
      throw error;
    }
  },

  // Get blocked users
  getBlockedUsers: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/blocked-users?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get blocked users error:', error);
      throw error;
    }
  },

  // Get user's activity
  getUserActivity: async (userId, page = 1, limit = 20) => {
    try {
      const endpoint = userId ? `/social/users/${userId}/activity` : '/social/activity';
      const response = await apiClient.get(`${endpoint}?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get user activity error:', error);
      throw error;
    }
  },

  // Get notifications
  getNotifications: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/notifications?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get notifications error:', error);
      throw error;
    }
  },

  // Mark notification as read
  markNotificationRead: async (notificationId) => {
    try {
      const response = await apiClient.put(`/social/notifications/${notificationId}/read`);
      return response;
    } catch (error) {
      console.error('Mark notification read error:', error);
      throw error;
    }
  },

  // Get suggested users to follow
  getSuggestedUsers: async (limit = 10) => {
    try {
      const response = await apiClient.get(`/social/suggested-users?limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get suggested users error:', error);
      throw error;
    }
  },

  // Create style challenge
  createStyleChallenge: async (challengeData) => {
    try {
      const response = await apiClient.post('/social/challenges', challengeData);
      return response;
    } catch (error) {
      console.error('Create style challenge error:', error);
      throw error;
    }
  },

  // Get active challenges
  getActiveChallenges: async (page = 1, limit = 20) => {
    try {
      const response = await apiClient.get(`/social/challenges?page=${page}&limit=${limit}`);
      return response;
    } catch (error) {
      console.error('Get active challenges error:', error);
      throw error;
    }
  },

  // Participate in challenge
  participateInChallenge: async (challengeId, participationData) => {
    try {
      const response = await apiClient.post(`/social/challenges/${challengeId}/participate`, participationData);
      return response;
    } catch (error) {
      console.error('Participate in challenge error:', error);
      throw error;
    }
  }
};

export default socialApi;