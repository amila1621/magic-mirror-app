/**
 * Utility functions to standardize outfit data structure across different screens
 * Handles both legacy and new data formats from API responses
 */

/**
 * Extract primary color name from various data structures
 * @param {Object} rawData - Raw outfit data
 * @returns {string} Primary color name
 */
const extractPrimaryColor = (rawData) => {
  // New format with hex codes
  if (rawData.insights?.colors?.primary?.name) {
    return rawData.insights.colors.primary.name;
  }
  
  // Old format
  if (rawData.insights?.colors?.primary) {
    return rawData.insights.colors.primary;
  }
  
  // Fallback
  return rawData.colors?.primary || 'Unknown';
};

/**
 * Extract primary color hex code from various data structures
 * @param {Object} rawData - Raw outfit data
 * @returns {string} Primary color hex code
 */
const extractPrimaryColorHex = (rawData) => {
  // New format with hex codes
  if (rawData.insights?.colors?.primary?.hex) {
    return rawData.insights.colors.primary.hex;
  }
  
  // Fallback to null - will use color name conversion
  return null;
};

/**
 * Extract secondary color names from various data structures
 * @param {Object} rawData - Raw outfit data
 * @returns {Array} Array of secondary color names
 */
const extractSecondaryColors = (rawData) => {
  // New format with hex codes
  if (Array.isArray(rawData.insights?.colors?.secondary) && 
      rawData.insights.colors.secondary[0]?.name) {
    return rawData.insights.colors.secondary.map(color => color.name);
  }
  
  // Old format
  if (Array.isArray(rawData.insights?.colors?.secondary)) {
    return rawData.insights.colors.secondary;
  }
  
  // Fallback
  return Array.isArray(rawData.colors?.secondary) ? rawData.colors.secondary : [];
};

/**
 * Extract secondary color hex codes from various data structures
 * @param {Object} rawData - Raw outfit data
 * @returns {Array} Array of secondary color hex codes
 */
const extractSecondaryColorsHex = (rawData) => {
  // New format with hex codes
  if (Array.isArray(rawData.insights?.colors?.secondary) && 
      rawData.insights.colors.secondary[0]?.hex) {
    return rawData.insights.colors.secondary.map(color => color.hex);
  }
  
  // Fallback to null - will use color name conversion
  return [];
};

/**
 * Safely converts value to string, ensuring null/undefined become default value
 * @param {any} value - Value to convert
 * @param {string} defaultValue - Default value if input is null/undefined
 * @returns {string} Safe string value
 */
const safeStringify = (value, defaultValue = 'Unknown') => {
  if (value === null || value === undefined) {
    return defaultValue;
  }
  return String(value);
};

/**
 * Transforms outfit data to a consistent format
 * @param {Object} rawData - Raw outfit data from API or navigation params
 * @param {Object} options - Transformation options
 * @returns {Object} Standardized outfit data
 */
export const transformOutfitData = (rawData, options = {}) => {
  if (!rawData) return null;

  // Handle different data sources
  const isFromInsights = options.source === 'insights';
  const isFromDetails = options.source === 'details';

  return {
    // Basic properties
    id: rawData.id,
    image_url: rawData.image_url || rawData.image_path,
    thumbnail_url: rawData.thumbnail_url,
    local_photo_reference: rawData.local_photo_reference,
    created_at: rawData.created_at,
    is_favorite: rawData.is_favorite || false,
    title: rawData.title,
    analysis_confidence: rawData.analysis_confidence,
    wardrobe_items: rawData.wardrobe_items || [],
    
    // Colors data - handle nested insights structure and new hex format
    colors: {
      primary: extractPrimaryColor(rawData),
      primaryHex: extractPrimaryColorHex(rawData),
      secondary: extractSecondaryColors(rawData),
      secondaryHex: extractSecondaryColorsHex(rawData),
      harmony: rawData.insights?.color_analysis?.color_harmony || rawData.insights?.colors?.harmony || rawData.colors?.harmony || 0,
      harmony_rating: rawData.insights?.color_analysis?.color_harmony || rawData.insights?.colors?.harmony_rating || rawData.colors?.harmony_rating || rawData.colors?.harmony || 0,
      harmony_assessment: rawData.insights?.colors?.harmony_assessment || rawData.insights?.colors?.color_confidence || rawData.colors?.harmony_assessment || rawData.colors?.color_confidence,
      palette: rawData.insights?.colors?.palette || rawData.colors?.palette
    },
    
    // Style data - handle nested insights structure
    style: {
      category: safeStringify(rawData.insights?.style?.category || rawData.style?.category || rawData.style, 'Unknown'),
      formality: rawData.insights?.style?.formality || rawData.style?.formality,
      occasion: rawData.insights?.style?.occasion || rawData.style?.occasion || rawData.occasion,
      elements: rawData.insights?.style?.elements || rawData.style?.elements || []
    },
    
    // Fit data
    fit: rawData.insights?.fit || rawData.fit,
    
    // Suggestions - handle both array of strings and array of objects
    suggestions: transformSuggestions(rawData.suggestions),
    
    // Trends data
    trends: rawData.insights?.trends || rawData.trends || [],
    
    // Tags data - handle both string tags and object tags
    tags: transformTags(rawData.tags),
    
    // Occasion
    occasion: rawData.occasion,
    
    // Quick Insights fields - handle both flattened and nested structures
    overall_appeal: rawData.overall_appeal || rawData.insights?.overall_appeal,
    body_flattering: rawData.body_flattering || rawData.insights?.body_flattering,
    occasion_appropriateness: rawData.occasion_appropriateness || rawData.insights?.occasion_appropriateness,
    style_personality: rawData.style_personality || rawData.insights?.style_personality,
    
    // Store full insights for backward compatibility
    insights: rawData.insights,

    // Top-level overall_score (may come from insights blob for saved outfits)
    overall_score: rawData.overall_score ?? rawData.insights?.overall_score ?? null,

    // Recommendations
    recommendations: rawData.recommendations
  };
};

/**
 * Transforms suggestions data to handle both string and object formats
 * @param {Array} suggestions - Raw suggestions array
 * @returns {Array} Standardized suggestions array
 */
const transformSuggestions = (suggestions) => {
  if (!Array.isArray(suggestions)) return [];
  
  return suggestions.map((suggestion, index) => {
    if (typeof suggestion === 'string') {
      return {
        text: suggestion,
        type: 'general',
        index: index + 1
      };
    } else if (typeof suggestion === 'object' && suggestion !== null) {
      return {
        text: suggestion.suggestion || suggestion.text || String(suggestion),
        type: suggestion.type || 'general',
        index: index + 1,
        ...suggestion // preserve any additional properties
      };
    }
    return {
      text: String(suggestion),
      type: 'general',
      index: index + 1
    };
  });
};

/**
 * Transforms tags data to handle both string and object formats
 * @param {Array} tags - Raw tags array
 * @returns {Array} Standardized tags array
 */
const transformTags = (tags) => {
  if (!Array.isArray(tags)) return [];
  
  return tags.map((tag, index) => {
    if (typeof tag === 'string') {
      return {
        id: index,
        name: tag,
        type: 'auto-generated'
      };
    } else if (typeof tag === 'object' && tag !== null) {
      return {
        id: tag.id || index,
        name: tag.name || String(tag),
        type: tag.type || 'auto-generated',
        ...tag // preserve any additional properties
      };
    }
    return {
      id: index,
      name: String(tag),
      type: 'auto-generated'
    };
  });
};

/**
 * Creates a simplified data format for legacy compatibility
 * @param {Object} transformedData - Standardized outfit data
 * @returns {Object} Simplified data structure
 */
export const createSimplifiedFormat = (transformedData) => {
  if (!transformedData) return null;
  
  return {
    id: transformedData.id,
    image_url: transformedData.image_url,
    colors: transformedData.colors,
    style: transformedData.style.category,
    suggestions: transformedData.suggestions.map(s => s.text),
    occasion: transformedData.occasion
  };
};

/**
 * Validates if outfit data has required fields
 * @param {Object} outfitData - Outfit data to validate
 * @returns {Boolean} True if data is valid
 */
export const validateOutfitData = (outfitData) => {
  if (!outfitData || typeof outfitData !== 'object') return false;
  
  // Check for required fields
  const hasId = outfitData.id !== undefined;
  const hasImage = outfitData.image_url || outfitData.image_path;
  
  return hasId && hasImage;
};

export default {
  transformOutfitData,
  createSimplifiedFormat,
  validateOutfitData
};
