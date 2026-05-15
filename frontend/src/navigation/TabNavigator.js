import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SCREENS } from '../constants/routes';
import CustomTabBar, { TAB_BAR_HEIGHT } from './CustomTabBar';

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
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { paddingBottom: TAB_BAR_HEIGHT } }}
    >
      <Tab.Screen name={SCREENS.HOME}     component={HomeScreen} />
      <Tab.Screen name={SCREENS.WARDROBE} component={WardrobeScreen} />
      <Tab.Screen name={SCREENS.CAMERA}   component={CameraStackNavigator} options={{ sceneStyle: { paddingBottom: 0 } }} />
      <Tab.Screen name={SCREENS.INSIGHTS} component={InsightsStackNavigator} />
      <Tab.Screen name={SCREENS.PROFILE}  component={ProfileScreen} />
    </Tab.Navigator>
  );
};

export default TabNavigator;