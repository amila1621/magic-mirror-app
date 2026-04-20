import React, { useEffect } from 'react';
import { View, ActivityIndicator, Image, Text, StyleSheet, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Purchases from 'react-native-purchases';
import { REVENUECAT_IOS_KEY, REVENUECAT_ANDROID_KEY } from '@env';
import useAuthStore from '../store/zustand/authStore';
import subscriptionApi from '../api/subscriptionApi';
import { COLORS } from '../constants/colors';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  splashContent: {
    alignItems: 'center',
  },
  logo: {
    width: 150,
    height: 150,
    resizeMode: 'contain',
    marginBottom: 30,
  },
  appName: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.primary || '#FF8370',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  tagline: {
    fontSize: 14,
    color: '#666666',
    marginBottom: 30,
    fontStyle: 'italic',
    fontWeight: '500',
  },
  loaderContainer: {
    marginTop: 40,
  },
  versionText: {
    fontSize: 14,
    color: '#999999',
    marginTop: 12,
    fontWeight: '500',
  },
});

const AuthProvider = ({ children }) => {
  const { isLoggedIn, token, loginSuccess } = useAuthStore();
  const [isInitializing, setIsInitializing] = React.useState(true);

  useEffect(() => {
    const RC_API_KEY = Platform.select({
      ios: REVENUECAT_IOS_KEY,
      android: REVENUECAT_ANDROID_KEY,
    });
    Purchases.configure({ apiKey: RC_API_KEY });
    Purchases.setLogLevel(Purchases.LOG_LEVEL.ERROR);
  }, []);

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

          if (userData?.id) {
            Purchases.logIn(String(userData.id)).catch(() => {});
          }

          // Refresh subscription status from backend on every app startup
          try {
            const status = await subscriptionApi.getStatus();
            useAuthStore.getState().updateSubscription(status.is_premium ? 'premium' : 'free');
          } catch (_) {}
        }
      } catch (error) {
        console.error('Error restoring authentication state:', error);
      } finally {
        // Keep splash screen visible for at least 2.5 seconds
        setTimeout(() => {
          setIsInitializing(false);
        }, 2000);
      }
    };

    bootstrapAsync();
  }, []);

  if (isInitializing) {
    return (
      <View style={styles.container}>
        <View style={styles.splashContent}>
          <Image
            source={require('../../assets/images/splash-icon.png')}
            style={styles.logo}
          />
          <Text style={styles.appName}>Magic Mirror</Text>
          <Text style={styles.tagline}>Your Personal Fashion Designer</Text>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.versionText}>v1.0.0</Text>
        </View>
        <View style={styles.loaderContainer} />
      </View>
    );
  }

  return children;
};

export default AuthProvider;