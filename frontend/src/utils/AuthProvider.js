import React, { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import useAuthStore from '../store/zustand/authStore';
import { COLORS } from '../constants/colors';

const AuthProvider = ({ children }) => {
  const { isLoggedIn, token, loginSuccess } = useAuthStore();
  const [isInitializing, setIsInitializing] = React.useState(true);

  useEffect(() => {
    // Check if there's a token in AsyncStorage on app startup
    const bootstrapAsync = async () => {
      try {
        const storedToken = await AsyncStorage.getItem('auth_token');
        
        if (storedToken && !token) {
          // If a token exists in storage but not in state, restore it
          const userDataString = await AsyncStorage.getItem('user_data');
          const userData = userDataString ? JSON.parse(userDataString) : null;
          
          loginSuccess({
            token: storedToken,
            user: userData
          });
        }
      } catch (error) {
        console.error('Error restoring authentication state:', error);
      } finally {
        setIsInitializing(false);
      }
    };

    bootstrapAsync();
  }, []);

  if (isInitializing) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return children;
};

export default AuthProvider;