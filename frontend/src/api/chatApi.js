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
  discussOutfit: async (outfitId, message, conversationHistory = [], outfitData = null, imageBase64 = null) => {
    try {
      const response = await apiClient.post('/chat/discuss', {
        outfit_id: outfitId ? String(outfitId) : null,
        message,
        conversation_history: conversationHistory,
        outfit_data: outfitData,
        image_base64: imageBase64,
      });
      return response.data;
    } catch (error) {
      console.error('Chat discuss error:', error);
      throw error;
    }
  },

  // Get conversation starter for an outfit
  getConversationStarter: async (outfitId) => {
    try {
      const response = await apiClient.get(`/chat/starter/${outfitId}`);
      return response.data;
    } catch (error) {
      console.error('Get conversation starter error:', error);
      throw error;
    }
  },

  // Get quick suggestion prompts
  getQuickSuggestions: async (outfitId) => {
    try {
      const response = await apiClient.get(`/chat/suggestions/${outfitId}`);
      return response.data;
    } catch (error) {
      console.error('Get quick suggestions error:', error);
      throw error;
    }
  },

  // Generate quick suggestions based on analysis data (local fallback)
  generateQuickSuggestions: (analysisData) => {
    const suggestions = [];
    
    // Focus on single, specific questions to avoid overwhelming users
    if (analysisData?.insights?.colors) {
      suggestions.push("What do you think of my color choices?");
      suggestions.push("How can I improve this color combination?");
    }
    
    if (analysisData?.insights?.style) {
      suggestions.push("How would you style this differently?");
      suggestions.push("What accessories would complete this look?");
    }
    
    if (analysisData?.insights?.fit) {
      suggestions.push("What specific improvements would work best for my body type?");
    }
    
    // Add more focused, single-question suggestions
    suggestions.push("Where would this outfit work best?");
    suggestions.push("What's the one thing you'd change about this look?");
    suggestions.push("How can I make this more flattering?");
    suggestions.push("What similar style would you recommend?");
    
    return suggestions.slice(0, 4); // Return max 4 suggestions
  }
};

export default chatApi;
