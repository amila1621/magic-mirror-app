import React, { useRef, useEffect, useState } from 'react';
import { View, DeviceEventEmitter } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SCREENS } from '../constants/routes';
import useAuthStore from '../store/zustand/authStore';
import { linkingConfig, deepLinkManager } from '../utils/deepLinking';
import NotificationProvider from '../utils/NotificationProvider';
import notificationService from '../services/notificationService';

// Import navigators
import AuthStackNavigator from './AuthStackNavigator';
import TabNavigator from './TabNavigator';

// Import additional screens
import OutfitDetailsScreen from '../screens/outfit/OutfitDetailsScreen';
import StyleInspirationScreen from '../screens/style/StyleInspirationScreen';
import ColorTrendsScreen from '../screens/style/ColorTrendsScreen';
import HistoryScreen from '../screens/history/HistoryScreen';
import VirtualTryOnScreen from '../screens/tryon/VirtualTryOnScreen';
import LookbookScreen from '../screens/outfit/LookbookScreen';
import ChangePasswordScreen from '../screens/profile/ChangePasswordScreen';
import PrivacyPolicyScreen from '../screens/profile/PrivacyPolicyScreen';
import TermsOfServiceScreen from '../screens/profile/TermsOfServiceScreen';
import SubscriptionScreen from '../screens/subscription/SubscriptionScreen';
import GeneralInsightsScreen from '../screens/insights/GeneralInsightsScreen';
import WeeklyReportScreen from '../screens/insights/WeeklyReportScreen';
import OnboardingScreen from '../screens/auth/OnboardingScreen';

const RootStack = createNativeStackNavigator();
const LoadingScreen = () => <View style={{ flex: 1, backgroundColor: '#1C1428' }} />;

const RootNavigator = () => {
  const isLoggedIn = useAuthStore(state => state.isLoggedIn);
  const navigationRef = useRef();

  // null = still reading AsyncStorage, true/false = resolved
  const [hasSeenOnboarding, setHasSeenOnboarding] = useState(null);

  useEffect(() => {
    deepLinkManager.initialize(navigationRef.current);
    notificationService.navigationRef = navigationRef;
    return () => {
      deepLinkManager.cleanup();
      notificationService.navigationRef = null;
    };
  }, []);

  // Re-check onboarding flag every time login state changes
  useEffect(() => {
    if (!isLoggedIn) {
      setHasSeenOnboarding(null);
      return;
    }
    AsyncStorage.getItem('has_seen_onboarding').then(val => {
      setHasSeenOnboarding(val === 'true');
    }).catch(() => {
      setHasSeenOnboarding(true); // fail-safe: don't block on error
    });
  }, [isLoggedIn]);

  // Listen for onboarding completion signal from OnboardingScreen
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('onboarding_complete', () => {
      setHasSeenOnboarding(true);
    });
    return () => sub.remove();
  }, []);

  const [navReady, setNavReady] = useState(false);

  const onNavigationReady = () => {
    deepLinkManager.setReady(true);
    setNavReady(true);
  };

  // A notification tap that launched the app from closed: route it once the
  // main tabs are mounted (logged in and past onboarding)
  useEffect(() => {
    if (navReady && isLoggedIn && hasSeenOnboarding === true) {
      notificationService.handleInitialNotification();
    }
  }, [navReady, isLoggedIn, hasSeenOnboarding]);

  return (
    <NotificationProvider>
    <NavigationContainer
      ref={navigationRef}
      linking={linkingConfig}
      onReady={onNavigationReady}
    >
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        {!isLoggedIn ? (
          // Not logged in — show auth stack
          <RootStack.Screen name="Auth" component={AuthStackNavigator} />
        ) : hasSeenOnboarding === null ? (
          // Logged in but still reading AsyncStorage — blank screen (splash covers it)
          <RootStack.Screen name="Loading" component={LoadingScreen} />
        ) : !hasSeenOnboarding ? (
          // First-time user — show onboarding (privacy policy accessible from within)
          <>
            <RootStack.Screen name={SCREENS.ONBOARDING} component={OnboardingScreen} />
            <RootStack.Screen name={SCREENS.PRIVACY_POLICY} component={PrivacyPolicyScreen} />
          </>
        ) : (
          // Returning user — show main app
          <>
            <RootStack.Screen name="Main" component={TabNavigator} />

            {/* Additional screens accessible from main app */}
            <RootStack.Screen name={SCREENS.OUTFIT_DETAILS} component={OutfitDetailsScreen} />
            <RootStack.Screen name={SCREENS.STYLE_INSPIRATION} component={StyleInspirationScreen} />
            <RootStack.Screen name={SCREENS.COLOR_TRENDS} component={ColorTrendsScreen} />
            <RootStack.Screen name={SCREENS.HISTORY} component={HistoryScreen} />
            <RootStack.Screen name={SCREENS.LOOKBOOK} component={LookbookScreen} />
            <RootStack.Screen name={SCREENS.GENERAL_INSIGHTS} component={GeneralInsightsScreen} />
            <RootStack.Screen name={SCREENS.WEEKLY_REPORT} component={WeeklyReportScreen} />
            <RootStack.Screen name={SCREENS.CHANGE_PASSWORD} component={ChangePasswordScreen} />
            <RootStack.Screen name={SCREENS.PRIVACY_POLICY} component={PrivacyPolicyScreen} />
            <RootStack.Screen name={SCREENS.TERMS_OF_SERVICE} component={TermsOfServiceScreen} />
            <RootStack.Screen name={SCREENS.SUBSCRIPTION} component={SubscriptionScreen} />
            <RootStack.Screen name={SCREENS.VIRTUAL_TRYON} component={VirtualTryOnScreen} />
          </>
        )}

      </RootStack.Navigator>
    </NavigationContainer>
    </NotificationProvider>
  );
};

export default RootNavigator;
