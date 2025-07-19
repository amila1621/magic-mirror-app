import apiClient from './apiClient';

const chatApi = {
  // Chat with AI about a specific outfit
  chatWithAI: async (outfitId, message, chatHistory = []) => {
    try {
      const response = await apiClient.post('/chat/discuss', {
        outfit_id: String(outfitId),
        message,
        conversation_history: chatHistory
      });
      return response;
    } catch (error) {
      console.error('Chat with AI error:', error);
      throw error;
    }
  },

  // Legacy method for backward compatibility
  discussOutfit: async (outfitId, message, conversationHistory = [], outfitData = null) => {
    try {
      const response = await apiClient.post('/chat/discuss', {
        outfit_id: String(outfitId),
        message,
        conversation_history: conversationHistory,
        outfit_data: outfitData
      });
      return response;
    } catch (error) {
      console.error('Chat discuss error:', error);
      throw error;
    }
  },

  // Get conversation starter for an outfit
  getConversationStarter: async (outfitId) => {
    try {
      const response = await apiClient.get(`/chat/starter/${outfitId}`);
      return response;
    } catch (error) {
      console.error('Get conversation starter error:', error);
      throw error;
    }
  },

  // Get quick suggestion prompts
  getQuickSuggestions: async (outfitId) => {
    try {
      const response = await apiClient.get(`/chat/suggestions/${outfitId}`);
      return response;
    } catch (error) {
      console.error('Get quick suggestions error:', error);
      throw error;
    }
  },

  // Generate quick suggestions based on analysis data (local fallback)
  generateQuickSuggestions: (analysisData) => {
    const suggestions = [];
    
    if (analysisData?.insights?.colors) {
      suggestions.push("Why did you choose this color combination?");
      suggestions.push("What colors would work better with this outfit?");
    }
    
    if (analysisData?.insights?.style) {
      suggestions.push("How can I make this outfit more formal?");
      suggestions.push("What accessories would complement this style?");
    }
    
    if (analysisData?.insights?.fit) {
      suggestions.push("How can I improve the fit of this outfit?");
    }
    
    suggestions.push("What occasion is this outfit best for?");
    suggestions.push("How can I style this differently?");
    
    return suggestions.slice(0, 4); // Return max 4 suggestions
  }
};

export default chatApi;
