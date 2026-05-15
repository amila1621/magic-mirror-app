import React, { useRef, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SCREENS } from '../constants/routes';
import useAuthStore from '../store/zustand/authStore';
import { linkingConfig, deepLinkManager } from '../utils/deepLinking';

// Import navigators
import AuthStackNavigator from './AuthStackNavigator';
import TabNavigator from './TabNavigator';

// Import additional screens
import OutfitDetailsScreen from '../screens/outfit/OutfitDetailsScreen';
import StyleInspirationScreen from '../screens/style/StyleInspirationScreen';
import ColorTrendsScreen from '../screens/style/ColorTrendsScreen';
import HistoryScreen from '../screens/history/HistoryScreen';
import LookbookScreen from '../screens/outfit/LookbookScreen';
import ChangePasswordScreen from '../screens/profile/ChangePasswordScreen';
import PrivacyPolicyScreen from '../screens/profile/PrivacyPolicyScreen';
import TermsOfServiceScreen from '../screens/profile/TermsOfServiceScreen';
import SubscriptionScreen from '../screens/subscription/SubscriptionScreen';
import GeneralInsightsScreen from '../screens/insights/GeneralInsightsScreen';
import WeeklyReportScreen from '../screens/insights/WeeklyReportScreen';

// Import test screens (development only)
const ConnectionTestScreen = __DEV__
  ? require('../screens/ConnectionTestScreen').default
  : null;

const RootStack = createNativeStackNavigator();

const RootNavigator = () => {
  const isLoggedIn = useAuthStore(state => state.isLoggedIn);
  const navigationRef = useRef();

  useEffect(() => {
    // Initialize deep linking
    deepLinkManager.initialize(navigationRef.current);
    
    // Cleanup on unmount
    return () => {
      deepLinkManager.cleanup();
    };
  }, []);

  const onNavigationReady = () => {
    // Set navigation ready state for deep linking
    deepLinkManager.setReady(true);
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linkingConfig}
      onReady={onNavigationReady}
    >
      <RootStack.Navigator screenOptions={{ headerShown: false }}>
        {!isLoggedIn ? (
          // Auth flow
          <RootStack.Screen name="Auth" component={AuthStackNavigator} />
        ) : (
          // Main app flow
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
          </>
        )}
        
        {/* Test screens - development only */}
        {__DEV__ && ConnectionTestScreen && (
          <RootStack.Screen name={SCREENS.CONNECTION_TEST} component={ConnectionTestScreen} />
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
};

export default RootNavigator;