// src/navigation/MainNavigator.js
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';

// Import screens
import HomeScreen from '../screens/HomeScreen';
import CameraScreen from '../screens/camera/CameraScreen';
import PhotoConfirmScreen from '../screens/camera/PhotoConfirmScreen';
import InsightsScreen from '../screens/insights/InsightsScreen';
import InsightDetailsScreen from '../screens/insights/InsightDetailsScreen';
import ProfileScreen from '../screens/profile/ProfileScreen';
import SettingsScreen from '../screens/profile/SettingsScreen';
import SubscriptionScreen from '../screens/subscription/SubscriptionScreen';
import PaymentScreen from '../screens/subscription/PaymentScreen';

// Import constants
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';

// Create navigators
const Tab = createBottomTabNavigator();
const HomeStack = createStackNavigator();
const CameraStack = createStackNavigator();
const InsightsStack = createStackNavigator();
const ProfileStack = createStackNavigator();

// Common screen options for stack navigators
const screenOptions = {
  headerStyle: {
    backgroundColor: colors.white,
    elevation: 0, // Remove shadow on Android
    shadowOpacity: 0, // Remove shadow on iOS
    borderBottomWidth: 0,
  },
  headerTintColor: colors.text,
  headerTitleStyle: {
    ...typography.h2,
    fontWeight: '600',
  },
  headerBackTitleVisible: false,
  cardStyle: { backgroundColor: colors.background },
};

// Home Stack
const HomeStackNavigator = () => {
  return (
    <HomeStack.Navigator screenOptions={screenOptions}>
      <HomeStack.Screen 
        name="HomeScreen" 
        component={HomeScreen} 
        options={{ 
          title: 'Fashion Insight',
          headerShown: false,
        }} 
      />
    </HomeStack.Navigator>
  );
};

// Camera Stack
const CameraStackNavigator = () => {
  return (
    <CameraStack.Navigator screenOptions={screenOptions}>
      <CameraStack.Screen 
        name="CameraScreen" 
        component={CameraScreen} 
        options={{ 
          title: 'Take Photo',
          headerShown: false 
        }} 
      />
      <CameraStack.Screen 
        name="PhotoConfirm" 
        component={PhotoConfirmScreen} 
        options={{ 
          title: 'Review Photo',
          headerShown: false 
        }} 
      />
    </CameraStack.Navigator>
  );
};

// Insights Stack
const InsightsStackNavigator = () => {
  return (
    <InsightsStack.Navigator screenOptions={screenOptions}>
      <InsightsStack.Screen 
        name="InsightsScreen" 
        component={InsightsScreen} 
        options={{ title: 'My Outfit History' }} 
      />
      <InsightsStack.Screen 
        name="InsightDetails" 
        component={InsightDetailsScreen} 
        options={{ title: 'Outfit Analysis' }} 
      />
    </InsightsStack.Navigator>
  );
};

// Profile Stack
const ProfileStackNavigator = () => {
  return (
    <ProfileStack.Navigator screenOptions={screenOptions}>
      <ProfileStack.Screen 
        name="ProfileScreen" 
        component={ProfileScreen} 
        options={{ title: 'My Profile' }} 
      />
      <ProfileStack.Screen 
        name="Settings" 
        component={SettingsScreen} 
        options={{ title: 'Settings' }} 
      />
      <ProfileStack.Screen 
        name="Subscription" 
        component={SubscriptionScreen} 
        options={{ title: 'Premium Features' }} 
      />
      <ProfileStack.Screen 
        name="Payment" 
        component={PaymentScreen} 
        options={{ title: 'Complete Purchase' }} 
      />
    </ProfileStack.Navigator>
  );
};

// Main Tab Navigator
const MainNavigator = () => {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused, color, size }) => {
          let iconName;

          if (route.name === 'Home') {
            iconName = focused ? 'home' : 'home-outline';
          } else if (route.name === 'Camera') {
            iconName = focused ? 'camera' : 'camera-outline';
          } else if (route.name === 'Insights') {
            iconName = focused ? 'analytics' : 'analytics-outline';
          } else if (route.name === 'Profile') {
            iconName = focused ? 'person' : 'person-outline';
          }

          return <Ionicons name={iconName} size={size} color={color} />;
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.lightText,
        tabBarLabelStyle: {
          ...typography.caption,
          fontWeight: '500',
        },
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.border,
          paddingTop: 5,
          height: 60,
        },
        headerShown: false,
      })}
    >
      <Tab.Screen name="Home" component={HomeStackNavigator} />
      <Tab.Screen name="Camera" component={CameraStackNavigator} />
      <Tab.Screen name="Insights" component={InsightsStackNavigator} />
      <Tab.Screen name="Profile" component={ProfileStackNavigator} />
    </Tab.Navigator>
  );
};

export default MainNavigator;