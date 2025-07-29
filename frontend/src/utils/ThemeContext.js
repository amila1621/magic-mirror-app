import React, { createContext, useContext, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { LIGHT_THEME, DARK_THEME } from '../constants/colors';
import { useAuthStore } from '../store/zustand';

// Create Theme Context
const ThemeContext = createContext();

// Theme Provider Component
export const ThemeProvider = ({ children }) => {
  const { user, updateUser } = useAuthStore();
  const [isDarkMode, setIsDarkMode] = useState(user?.darkMode || false);

  // Update theme when user darkMode preference changes
  useEffect(() => {
    if (user?.darkMode !== undefined) {
      setIsDarkMode(user.darkMode);
    }
  }, [user?.darkMode]);

  // Get current theme colors
  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;

  // Toggle theme function
  const toggleTheme = async () => {
    const newDarkMode = !isDarkMode;
    setIsDarkMode(newDarkMode);
    
    // Update user preference in store
    updateUser({ darkMode: newDarkMode });
    
    // Note: The ProfileScreen handles backend persistence
    console.log(`<¨ Theme changed to: ${newDarkMode ? 'Dark' : 'Light'} mode`);
  };

  // Set theme based on user preference
  const setTheme = (darkMode) => {
    setIsDarkMode(darkMode);
    updateUser({ darkMode });
  };

  const contextValue = {
    isDarkMode,
    theme,
    colors: theme, // Alias for backward compatibility
    toggleTheme,
    setTheme,
  };

  return (
    <ThemeContext.Provider value={contextValue}>
      {/* Update status bar style based on theme */}
      <StatusBar style={isDarkMode ? 'light' : 'dark'} />
      {children}
    </ThemeContext.Provider>
  );
};

// Custom hook to use theme
export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

// Hook to get current colors (for easier migration)
export const useColors = () => {
  const { colors } = useTheme();
  return colors;
};

// Helper function to get theme-aware styles
export const createThemedStyles = (styleFunction) => {
  return (theme) => styleFunction(theme);
};

// Utility to create responsive styles based on theme
export const getThemedStyle = (lightStyle, darkStyle, isDarkMode) => {
  return isDarkMode ? darkStyle : lightStyle;
};

export default ThemeContext;