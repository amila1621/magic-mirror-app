// Main Navigator for Fashion Insight App
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createStackNavigator } from '@react-navigation/stack';
import { StyleSheet, View, Text } from 'react-native';
import { useSelector } from 'react-redux';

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
import { PRIMARY, NEUTRAL } from '../constants/colors';
import { TEXT_STYLE } from '../constants/typography';

// Create navigators
const Tab = createBottomTabNavigator();
const HomeStack = createStackNavigator();
const CameraStack = createStackNavigator();
const InsightsStack = createStackNavigator();
const ProfileStack = createStackNavigator();

// Home stack navigator
const HomeStackNavigator = () => (
  <HomeStack.Navigator
    screenOptions={{
      headerStyle: styles.header,
      headerTintColor: NEUTRAL.DARKEST,
      headerTitleStyle: styles.headerTitle,
    }}
  >
    <HomeStack.Screen 
      name="HomeScreen" 
      component={HomeScreen} 
      options={{ title: 'Fashion Insight' }}
    />
  </HomeStack.Navigator>
);

// Camera stack navigator
const CameraStackNavigator = () => (
  <CameraStack.Navigator
    screenOptions={{
      headerShown: false,
    }}
  >
    <CameraStack.Screen name="CameraScreen" component={CameraScreen} />
    <CameraStack.Screen name="PhotoConfirm" component={PhotoConfirmScreen} />
  </CameraStack.Navigator>
);

// Insights stack navigator
const InsightsStackNavigator = () => (
  <InsightsStack.Navigator
    screenOptions={{
      headerStyle: styles.header,
      headerTintColor: NEUTRAL.DARKEST,
      headerTitleStyle: styles.headerTitle,
    }}
  >
    <InsightsStack.Screen 
      name="InsightsScreen" 
      component={InsightsScreen} 
      options={{ title: 'My Outfits' }}
    />
    <InsightsStack.Screen 
      name="InsightDetails" 
      component={InsightDetailsScreen} 
      options={{ title: 'Outfit Analysis' }}
    />
  </InsightsStack.Navigator>
);

// Profile stack navigator
const ProfileStackNavigator = () => (
  <ProfileStack.Navigator
    screenOptions={{
      headerStyle: styles.header,
      headerTintColor: NEUTRAL.DARKEST,
      headerTitleStyle: styles.headerTitle,
    }}
  >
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
      options={{ title: 'Premium Subscription' }}
    />
    <ProfileStack.Screen 
      name="Payment" 
      component={PaymentScreen} 
      options={{ title: 'Payment' }}
    />
  </ProfileStack.Navigator>
);

// Tab Icons (simplified for now)
const TabIcon = ({ name, focused }) => (
  <View style={styles.tabIconContainer}>
    <Text style={[
      styles.tabIconText,
      focused ? styles.tabIconTextActive : null
    ]}>
      {name.charAt(0).toUpperCase()}
    </Text>
  </View>
);

/**
 * Main navigator for authenticated users
 * Uses a bottom tab navigator with nested stack navigators for each tab
 */
const MainNavigator = () => {
  const { user } = useSelector(state => state.auth);
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: PRIMARY.MAIN,
        tabBarInactiveTintColor: NEUTRAL.DARK,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: styles.tabBar,
        headerShown: false,
      }}
    >
      <Tab.Screen 
        name="Home" 
        component={HomeStackNavigator} 
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="Home" focused={focused} />,
          tabBarLabel: 'Home',
        }}
      />
      
      <Tab.Screen 
        name="Camera" 
        component={CameraStackNavigator} 
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="Camera" focused={focused} />,
          tabBarLabel: 'Analyze',
        }}
      />
      
      <Tab.Screen 
        name="Insights" 
        component={InsightsStackNavigator} 
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="Insights" focused={focused} />,
          tabBarLabel: 'Outfits',
          tabBarBadge: !isPremium ? 'Free' : undefined,
          tabBarBadgeStyle: styles.freeBadge,
        }}
      />
      
      <Tab.Screen 
        name="Profile" 
        component={ProfileStackNavigator} 
        options={{
          tabBarIcon: ({ focused }) => <TabIcon name="Profile" focused={focused} />,
          tabBarLabel: 'Profile',
          tabBarBadge: isPremium ? 'Pro' : undefined,
          tabBarBadgeStyle: isPremium ? styles.proBadge : undefined,
        }}
      />
    </Tab.Navigator>
  );
};

const styles = StyleSheet.create({
  header: {
    backgroundColor: NEUTRAL.LIGHTEST,
    elevation: 2,
    shadowOpacity: 0.1,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  headerTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
  },
  tabBar: {
    backgroundColor: NEUTRAL.LIGHTEST,
    borderTopColor: NEUTRAL.LIGHTER,
    height: 60,
    paddingBottom: 5,
    paddingTop: 5,
  },
  tabLabel: {
    ...TEXT_STYLE.CAPTION,
    fontSize: 10,
  },
  tabIconContainer: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: NEUTRAL.LIGHTER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tabIconText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: NEUTRAL.DARK,
  },
  tabIconTextActive: {
    color: PRIMARY.MAIN,
  },
  freeBadge: {
    backgroundColor: NEUTRAL.DARK,
    fontSize: 8,
  },
  proBadge: {
    backgroundColor: PRIMARY.MAIN,
    fontSize: 8,
  },
});

export default MainNavigator;