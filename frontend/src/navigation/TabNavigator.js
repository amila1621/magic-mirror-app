import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { COLORS } from '../constants/colors';
import { SCREENS } from '../constants/routes';
import { HomeIcon, CameraIcon, InsightsIcon, WardrobeIcon, ProfileIcon } from '../utils/MaterialIcons';

// Import screens
import HomeScreen from '../screens/HomeScreen';
import InsightsStackNavigator from './InsightsStackNavigator';
import ProfileScreen from '../screens/profile/ProfileScreen';
import CameraStackNavigator from './CameraStackNavigator';
import WardrobeScreen from '../screens/wardrobe/WardrobeScreen';

const Tab = createBottomTabNavigator();

const TabNavigator = () => {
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
        component={InsightsStackNavigator}
        options={{
          tabBarLabel: 'Insights',
          tabBarIcon: ({ color, size }) => (
            <InsightsIcon size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen 
        name={SCREENS.WARDROBE} 
        component={WardrobeScreen}
        options={{
          tabBarLabel: 'Wardrobe',
          tabBarIcon: ({ color, size }) => (
            <WardrobeIcon size={size} color={color} />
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

export default TabNavigator;