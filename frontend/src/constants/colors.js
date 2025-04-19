// Color palette for Fashion Insight App

// Primary brand colors - Based on the main color AA60C8 (purple)
export const PRIMARY = {
    MAIN: '#AA60C8', // Main brand color - the purple you specified
    LIGHT: '#C48DDB', // Lighter version of main color
    DARK: '#8A3BA9', // Darker version of main color
    CONTRAST: '#FFFFFF', // Text color on primary background
  };
  
  // Secondary brand colors - Complementary to purple
  export const SECONDARY = {
    MAIN: '#60C8A9', // Teal/mint color that complements purple
    LIGHT: '#8DDBC4', // Lighter version
    DARK: '#3BA98A', // Darker version
    CONTRAST: '#FFFFFF', // Text color on secondary background
  };
  
  // Neutral colors for UI elements
  export const NEUTRAL = {
    LIGHTEST: '#FFFFFF',
    LIGHTER: '#F5F5F5',
    LIGHT: '#E0E0E0',
    MEDIUM: '#9E9E9E',
    DARK: '#616161',
    DARKER: '#3A3A3A',
    DARKEST: '#121212',
  };
  
  // Semantic colors for feedback
  export const SEMANTIC = {
    SUCCESS: '#4CAF50', // Green
    WARNING: '#FF9800', // Orange
    ERROR: '#F44336', // Red
    INFO: '#2196F3', // Blue
  };
  
  // Color combinations for fashion analysis
  export const FASHION = {
    WARM: ['#FF5722', '#FF9800', '#FFEB3B'], // Warm colors (orange, amber, yellow)
    COOL: ['#2196F3', '#03A9F4', '#00BCD4'], // Cool colors (blues, cyans)
    NEUTRAL: ['#795548', '#9E9E9E', '#607D8B'], // Neutral colors (browns, grays)
    CONTRAST: ['#000000', '#FFFFFF'], // Black and white
    SEASONAL: {
      SPRING: ['#A5D6A7', '#81C784', '#4CAF50'], // Light greens
      SUMMER: ['#90CAF9', '#64B5F6', '#2196F3'], // Light blues
      FALL: ['#FFCC80', '#FFB74D', '#FF9800'], // Oranges, ambers
      WINTER: ['#9575CD', '#7E57C2', '#673AB7'], // Purples
    },
  };
  
  /**
   * Helper function to add opacity to a color
   * 
   * @param {string} color - The hex color code
   * @param {number} opacity - Opacity value between 0 and 1
   * @returns {string} - Color with opacity in rgba format
   */
  export const withOpacity = (color, opacity) => {
    // Default to fully opaque if no opacity provided
    if (opacity === undefined) opacity = 1;
    
    // Handle colors in #RGB format
    if (color.length === 4) {
      const r = parseInt(color[1] + color[1], 16);
      const g = parseInt(color[2] + color[2], 16);
      const b = parseInt(color[3] + color[3], 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    
    // Handle colors in #RRGGBB format
    if (color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${opacity})`;
    }
    
    // If the color is already in rgba format or not a valid hex, return as is
    return color;
  };
  
  // Gradients for premium UI elements
  export const GRADIENTS = {
    PRIMARY: [PRIMARY.LIGHT, PRIMARY.MAIN, PRIMARY.DARK],
    SECONDARY: [SECONDARY.LIGHT, SECONDARY.MAIN, SECONDARY.DARK],
    PREMIUM: ['#AA60C8', '#9370DB'], // Purple to a softer purple
  };
  
  export default {
    PRIMARY,
    SECONDARY,
    NEUTRAL,
    SEMANTIC,
    FASHION,
    withOpacity,
    GRADIENTS,
  };