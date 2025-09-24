// Light Theme Colors
export const LIGHT_THEME = {
  // Primary colors
  primary: '#FF8370',    // Coral
  secondary: '#F5F5F5',  // Light gray
  accent: '#C64B8C',     // Mulberry
  
  // Featured colors from Fresh & Vibrant palette
  mint: '#98D7C2',       // Mint green
  periwinkle: '#CCCCFF', // Soft purple-blue
  deepTeal: '#006D77',   // Deep teal for CTA elements
  
  // Basic colors
  white: '#FFFFFF',      // Bright white
  black: '#000000',
  gray: '#CCCCCC',
  lightGray: '#F5F5F5',  // Matching secondary
  darkGray: '#666666',
  
  // App background
  background: '#FFFFFF', // Clean white background
  surface: '#FFFFFF',    // Card/surface background
  
  // Text colors
  text: {
    primary: '#333333',
    secondary: '#757575',
    tertiary: '#9E9E9E',
    inverse: '#FFFFFF',
  },
  
  // Status colors
  success: '#98D7C2',    // Using mint for success
  error: '#C64B8C',      // Using mulberry for error
  warning: '#FF8370',    // Using coral for warning
  info: '#006D77',       // Using deep teal for info
};

// Dark Theme Colors
export const DARK_THEME = {
  // Primary colors (slightly adjusted for dark mode)
  primary: '#FF8370',    // Keep coral but more vibrant
  secondary: '#2A2A2A',  // Dark gray
  accent: '#E55AA0',     // Brighter mulberry for dark mode
  
  // Featured colors adjusted for dark mode
  mint: '#7BC4A8',       // Slightly darker mint
  periwinkle: '#A5A5FF', // More vibrant periwinkle
  deepTeal: '#00A3B0',   // Brighter teal for dark mode
  
  // Basic colors
  white: '#FFFFFF',
  black: '#000000',
  gray: '#666666',
  lightGray: '#3A3A3A',  // Dark gray for light elements
  darkGray: '#1A1A1A',   // Very dark for deep elements
  
  // App background
  background: '#121212', // Material Design dark background
  surface: '#1E1E1E',    // Card/surface background in dark mode
  
  // Text colors
  text: {
    primary: '#FFFFFF',   // White text on dark background
    secondary: '#B3B3B3', // Light gray for secondary text
    tertiary: '#808080',  // Medium gray for tertiary text
    inverse: '#333333',   // Dark text for light surfaces
  },
  
  // Status colors (adjusted for dark mode)
  success: '#7BC4A8',    // Darker mint for better contrast
  error: '#E55AA0',      // Brighter mulberry
  warning: '#FF8370',    // Keep coral
  info: '#00A3B0',       // Brighter teal
};

// Default export for backward compatibility
export const COLORS = LIGHT_THEME;