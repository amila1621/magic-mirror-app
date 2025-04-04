// src/navigation/AppNavigator.js
import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { View, ActivityIndicator, StatusBar } from 'react-native';
import { useSelector, useDispatch } from 'react-redux';

// Import navigators
import AuthNavigator from './AuthNavigator';
import MainNavigator from './MainNavigator';

// Import hooks and services
import { useAuth } from '../hooks/useAuth';
import { colors } from '../constants/colors';
import { setIsLoading } from '../store/slices/uiSlice';

const AppNavigator = () => {
  const dispatch = useDispatch();
  const { isAuthenticated, initializing, checkAuth } = useAuth();
  const { isLoading } = useSelector(state => state.ui);
  const [authChecked, setAuthChecked] = useState(false);
  
  // Check authentication status when app starts
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        await checkAuth();
      } finally {
        setAuthChecked(true);
      }
    };
    
    initializeAuth();
  }, [checkAuth]);
  
  // If auth check hasn't completed, show a loading screen
  if (initializing || !authChecked) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }
  
  return (
    <NavigationContainer>
      <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
      
      {/* Main loading overlay that can be triggered from anywhere in the app */}
      {isLoading && (
        <View 
          style={{ 
            position: 'absolute', 
            zIndex: 1000, 
            width: '100%', 
            height: '100%', 
            justifyContent: 'center', 
            alignItems: 'center',
            backgroundColor: 'rgba(0,0,0,0.5)' 
          }}
        >
          <ActivityIndicator size="large" color={colors.white} />
        </View>
      )}
      
      {/* Show either auth flow or main app based on authentication state */}
      {isAuthenticated ? <MainNavigator /> : <AuthNavigator />}
    </NavigationContainer>
  );
};

// Function to show global loading state from anywhere in the app
export const showLoading = (dispatch, show = true) => {
  dispatch(setIsLoading(show));
};

export default AppNavigator;