// Main App Navigator for Fashion Insight App
import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { View, Text, StyleSheet, Button } from 'react-native';
import { initializeAuth } from '../store/slices/authSlice';
import AuthNavigator from './AuthNavigator';
import MainNavigator from './MainNavigator';
import Loading from '../components/common/Loading';
import { NEUTRAL, PRIMARY } from '../constants/colors';

/**
 * Root navigator that handles authentication state and initial loading
 * Switches between auth flow and main app flow based on login status
 */
const AppNavigator = () => {
  const dispatch = useDispatch();
  const [navError, setNavError] = useState(null);
  const [initializationTimeout, setInitializationTimeout] = useState(false);
  
  // Get auth state from Redux
  const { user, isInitialized, isLoading } = useSelector(state => state.auth);
  
  // Initialize authentication on app start
  useEffect(() => {
    console.log('AppNavigator - Starting auth initialization');
    
    const initAuth = async () => {
      try {
        await dispatch(initializeAuth()).unwrap();
        console.log('Auth initialization completed successfully');
      } catch (error) {
        console.error('Auth initialization error:', error);
        // Continue anyway to show the auth screens
        setInitializationTimeout(true);
      }
    };
    
    initAuth();
    
    // Set a timeout to force proceed after 3 seconds if initialization is stuck
    const timer = setTimeout(() => {
      console.log('Auth initialization timeout reached');
      setInitializationTimeout(true);
    }, 3000);
    
    return () => clearTimeout(timer);
  }, [dispatch]);
  
  // Show loading screen while initializing, unless timeout reached
  if (!isInitialized && !initializationTimeout) {
    console.log('AppNavigator - Showing loading screen during initialization');
    return <Loading overlay text="Starting up..." />;
  }
  
  // If there was a navigation error, show error screen with retry button
  if (navError) {
    console.log('AppNavigator - Navigation error screen shown');
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Navigation Error</Text>
        <Text style={styles.errorMessage}>{navError.toString()}</Text>
        <Button 
          title="Retry" 
          onPress={() => setNavError(null)}
          color={PRIMARY.MAIN}
        />
      </View>
    );
  }
  
  // Wrap navigation in error boundary
  try {
    console.log('AppNavigator - Rendering navigation container with', user ? 'MainNavigator' : 'AuthNavigator');
    return (
      <NavigationContainer
        onStateChange={() => {/* Intentionally empty to reduce logging */}}
        fallback={<Loading overlay text="Loading navigation..." />}
        onError={(error) => {
          console.error('Navigation error:', error);
          setNavError(error);
        }}
      >
        {user ? <MainNavigator /> : <AuthNavigator />}
      </NavigationContainer>
    );
  } catch (error) {
    console.error('Failed to render navigation:', error);
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Navigation Error</Text>
        <Text style={styles.errorMessage}>{error.toString()}</Text>
        <Button 
          title="Retry" 
          onPress={() => setNavError(null)}
          color={PRIMARY.MAIN}
        />
      </View>
    );
  }
};

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: PRIMARY.DARK,
    marginBottom: 10,
  },
  errorMessage: {
    fontSize: 14,
    color: NEUTRAL.DARKER,
    textAlign: 'center',
  },
});

export default AppNavigator;