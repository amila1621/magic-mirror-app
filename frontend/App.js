import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { COLORS } from './src/constants/colors';
import { SCREENS } from './src/constants/routes';
import IconProvider from './src/utils/IconProvider';
import AuthProvider from './src/utils/AuthProvider';
import useAuthStore from './src/store/zustand/authStore';
import ErrorBoundary from './src/components/ErrorBoundary';

// Import screens
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import ForgotPasswordScreen from './src/screens/auth/ForgotPasswordScreen';
import HomeScreen from './src/screens/HomeScreen';
import CameraScreen from './src/screens/camera/CameraScreen';
import PhotoPreviewScreen from './src/screens/camera/PhotoPreviewScreen';
import InsightsScreen from './src/screens/insights/InsightsScreen';
import ProfileScreen from './src/screens/profile/ProfileScreen';
import ZustandTestScreen from './src/screens/ZustandTestScreen';
import ConnectionTestScreen from './src/screens/ConnectionTestScreen';
import ApiTestScreen from './src/screens/test/ApiTestScreen';
import AuthTestScreen from './src/screens/test/AuthTestScreen';

// Import new screens
import OutfitDetailsScreen from './src/screens/outfit/OutfitDetailsScreen';
import StyleInspirationScreen from './src/screens/style/StyleInspirationScreen';
import ColorTrendsScreen from './src/screens/style/ColorTrendsScreen';
import HistoryScreen from './src/screens/history/HistoryScreen';
import LookbookScreen from './src/screens/outfit/LookbookScreen';

// Import profile screens - ADD THESE
import ChangePasswordScreen from './src/screens/profile/ChangePasswordScreen';
import PrivacyPolicyScreen from './src/screens/profile/PrivacyPolicyScreen';
import TermsOfServiceScreen from './src/screens/profile/TermsOfServiceScreen';

// Import subscription screen
import SubscriptionScreen from './src/screens/subscription/SubscriptionScreen';

// Import Icons
import { HomeIcon, CameraIcon, InsightsIcon, ProfileIcon } from './src/utils/MaterialIcons';

// Create navigators
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const CameraStack = createNativeStackNavigator();

// Camera Stack Navigator
const CameraStackNavigator = () => {
  return (
    <CameraStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <CameraStack.Screen name="CameraCapture" component={CameraScreen} />
      <CameraStack.Screen name="PhotoPreview" component={PhotoPreviewScreen} />
    </CameraStack.Navigator>
  );
};

// Bottom Tab Navigator
const MainTabNavigator = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.text.secondary,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '500',
        },
        tabBarStyle: {
          backgroundColor: COLORS.white,
          borderTopWidth: 1,
          borderTopColor: COLORS.lightGray,
          paddingTop: 5,
          height: 60,
        },
        headerShown: false,
      }}
    >
      <Tab.Screen 
        name={SCREENS.HOME} 
        component={HomeScreen} 
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => (
            <HomeIcon size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen 
        name={SCREENS.CAMERA} 
        component={CameraStackNavigator}
        options={{
          tabBarLabel: 'Camera',
          tabBarIcon: ({ color, size }) => (
            <CameraIcon size={size} color={color} />
          ),
        }} 
      />
      <Tab.Screen 
        name={SCREENS.INSIGHTS} 
        component={InsightsScreen}
        options={{
          tabBarLabel: 'Insights',
          tabBarIcon: ({ color, size }) => (
            <InsightsIcon size={size} color={color} />
          ),
        }} 
      />
      <Tab.Screen 
        name={SCREENS.PROFILE} 
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <ProfileIcon size={size} color={color} />
          ),
        }}  
      />
    </Tab.Navigator>
  );
};

export default function App() {
  // Get authentication state from Zustand store
  const isLoggedIn = useAuthStore(state => state.isLoggedIn);
  // Authentication has been re-enabled
  
  return (
    <ErrorBoundary>
      <IconProvider>
        <SafeAreaProvider>
          <StatusBar style="auto" />
          <AuthProvider>
            <NavigationContainer>
            <Stack.Navigator 
              initialRouteName={isLoggedIn ? "Main" : SCREENS.LOGIN}
              screenOptions={{
                headerShown: false,
              }}
            >
              {!isLoggedIn ? (
                // Auth screens - only shown when not logged in
                <>
                  <Stack.Screen name={SCREENS.LOGIN} component={LoginScreen} />
                  <Stack.Screen name={SCREENS.REGISTER} component={RegisterScreen} />
                  <Stack.Screen name={SCREENS.FORGOT_PASSWORD} component={ForgotPasswordScreen} />
                </>
              ) : (
                // Main app screens - only shown when logged in
                <>
                  <Stack.Screen name="Main" component={MainTabNavigator} />
                  {/* Use this name for reset navigation in place of SCREENS.MAIN_STACK */}
                </>
              )}
              
              {/* These screens are always available */}
              <Stack.Screen name="ZustandTest" component={ZustandTestScreen} />
              <Stack.Screen name={SCREENS.CONNECTION_TEST} component={ConnectionTestScreen} />
              <Stack.Screen name={SCREENS.API_TEST} component={ApiTestScreen} />
              <Stack.Screen name={SCREENS.AUTH_TEST} component={AuthTestScreen} />
              
              {/* Existing New Screens */}
              <Stack.Screen name={SCREENS.OUTFIT_DETAILS} component={OutfitDetailsScreen} />
              <Stack.Screen name={SCREENS.STYLE_INSPIRATION} component={StyleInspirationScreen} />
              <Stack.Screen name={SCREENS.COLOR_TRENDS} component={ColorTrendsScreen} />
              <Stack.Screen name={SCREENS.HISTORY} component={HistoryScreen} />
              <Stack.Screen name={SCREENS.LOOKBOOK} component={LookbookScreen} />
              
              {/* ADD THESE THREE SCREENS */}
              <Stack.Screen 
                name={SCREENS.CHANGE_PASSWORD} 
                component={ChangePasswordScreen}
                options={{ title: 'Change Password' }}
              />
              <Stack.Screen 
                name={SCREENS.PRIVACY_POLICY} 
                component={PrivacyPolicyScreen}
                options={{ title: 'Privacy Policy' }}
              />
              <Stack.Screen 
                name={SCREENS.TERMS_OF_SERVICE} 
                component={TermsOfServiceScreen}
                options={{ title: 'Terms of Service' }}
              />
              <Stack.Screen 
                name={SCREENS.SUBSCRIPTION} 
                component={SubscriptionScreen}
                options={{ title: 'Subscription' }}
              />
              
            </Stack.Navigator>
            </NavigationContainer>
          </AuthProvider>
        </SafeAreaProvider>
      </IconProvider>
    </ErrorBoundary>
  );
}