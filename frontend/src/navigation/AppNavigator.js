import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SCREENS } from '../constants/routes';
import { COLORS } from '../constants/colors';
import { useAuthStore } from '../store/zustand';

// Import screens
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import HomeScreen from '../screens/HomeScreen';
import CameraScreen from '../screens/camera/CameraScreen';
import PhotoPreviewScreen from '../screens/camera/PhotoPreviewScreen';
import InsightsScreen from '../screens/insights/InsightsScreen';
import StyleInspirationScreen from '../screens/StyleInspirationScreen'; 
import HistoryScreen from '../screens/history/HistoryScreen';
import ProfileScreen from '../screens/profile/ProfileScreen';
import ChangePasswordScreen from '../screens/profile/ChangePasswordScreen';
import PrivacyPolicyScreen from '../screens/profile/PrivacyPolicyScreen';
import TermsOfServiceScreen from '../screens/profile/TermsOfServiceScreen';

// Import test screens
import ConnectionTestScreen from '../screens/ConnectionTestScreen';
import ApiTestScreen from '../screens/test/ApiTestScreen';

// Create navigators
const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

// Main tab navigator (bottom tabs)
const MainTabNavigator = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.text.tertiary,
        tabBarStyle: {
          backgroundColor: COLORS.white,
          borderTopWidth: 1,
          borderTopColor: COLORS.lightGray,
          paddingBottom: 5,
          paddingTop: 5,
          height: 60,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '500',
        }
      }}
    >
      <Tab.Screen 
        name={SCREENS.HOME} 
        component={HomeScreen}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ color, size }) => (
            // Using simple emoji as placeholders for icons
            <Text style={{ fontSize: size, color }}>🏠</Text>
          ),
        }}
      />
      <Tab.Screen 
        name={SCREENS.CAMERA} 
        component={CameraScreen}
        options={{
          tabBarLabel: 'Camera',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size, color }}>📷</Text>
          ),
        }}
      />
      <Tab.Screen 
        name={SCREENS.INSIGHTS} 
        component={InsightsScreen}
        options={{
          tabBarLabel: 'Insights',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size, color }}>📊</Text>
          ),
        }}
      />
      <Tab.Screen 
        name={SCREENS.PROFILE} 
        component={ProfileScreen}
        options={{
          tabBarLabel: 'Profile',
          tabBarIcon: ({ color, size }) => (
            <Text style={{ fontSize: size, color }}>👤</Text>
          ),
        }}
      />
    </Tab.Navigator>
  );
};

// Placeholder for ForgotPassword screen
const ForgotPasswordPlaceholder = () => (
  <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
    <Text style={{ fontSize: 18, fontWeight: 'bold' }}>Forgot Password</Text>
    <Text style={{ marginTop: 10 }}>Coming soon!</Text>
  </View>
);

// Auth Stack Navigator
const AuthStackNavigator = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen name={SCREENS.LOGIN} component={LoginScreen} />
      <Stack.Screen name={SCREENS.REGISTER} component={RegisterScreen} />
      <Stack.Screen name={SCREENS.FORGOT_PASSWORD} component={ForgotPasswordPlaceholder} />
    </Stack.Navigator>
  );
};

// Camera Stack Navigator
const CameraStackNavigator = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <Stack.Screen name={SCREENS.CAMERA} component={CameraScreen} />
      <Stack.Screen name={SCREENS.PHOTO_PREVIEW} component={PhotoPreviewScreen} />
    </Stack.Navigator>
  );
};

// Main App Navigator
const AppNavigator = () => {
  // This would normally check if user is logged in from Zustand state
  // For testing, we'll set it to true to see the main app flow
  const isLoggedIn = useAuthStore((state) => state.token !== null);
  
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
        }}
      >
        {!isLoggedIn ? (
          // Auth flow
          <Stack.Screen 
            name="Auth" 
            component={AuthStackNavigator} 
            options={{ animationTypeForReplace: 'pop' }}
          />
        ) : (
          // Main app flow
          <>
            <Stack.Screen name={SCREENS.MAIN_STACK} component={MainTabNavigator} />
            <Stack.Screen name={SCREENS.PHOTO_PREVIEW} component={PhotoPreviewScreen} />
            <Stack.Screen name={SCREENS.INSIGHTS} component={InsightsScreen} />
            <Stack.Screen name={SCREENS.STYLE_INSPIRATION} component={StyleInspirationScreen} />
            <Stack.Screen name={SCREENS.CONNECTION_TEST} component={ConnectionTestScreen} />
            <Stack.Screen name={SCREENS.API_TEST} component={ApiTestScreen} />
            <Stack.Screen name={SCREENS.HISTORY} component={HistoryScreen} />
            <Stack.Screen name={SCREENS.CHANGE_PASSWORD} component={ChangePasswordScreen} />
            <Stack.Screen name={SCREENS.PRIVACY_POLICY} component={PrivacyPolicyScreen} />
            <Stack.Screen name={SCREENS.TERMS_OF_SERVICE} component={TermsOfServiceScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    padding: 20,
  },
  text: {
    fontSize: 22,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 10,
    textAlign: 'center',
  },
  subText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
});

export default AppNavigator;