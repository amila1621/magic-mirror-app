import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SCREENS } from '../constants/routes';

// Import insight screens
import GeneralInsightsScreen from '../screens/insights/GeneralInsightsScreen';
import InsightsScreen from '../screens/insights/InsightsScreen';

const InsightsStack = createNativeStackNavigator();

const InsightsStackNavigator = ({ route }) => {
  // Check if we have analysis results passed from PhotoPreviewScreen
  const hasAnalysisResults = route?.params?.analysisResults;

  return (
    <InsightsStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
      initialRouteName={hasAnalysisResults ? 'OutfitAnalysis' : 'GeneralInsights'}
    >
      {/* Default screen when tapping Insights tab - shows general insights */}
      <InsightsStack.Screen 
        name="GeneralInsights" 
        component={GeneralInsightsScreen}
        initialParams={route?.params}
      />
      
      {/* Screen for outfit analysis results */}
      <InsightsStack.Screen 
        name="OutfitAnalysis" 
        component={InsightsScreen}
        initialParams={route?.params}
      />
    </InsightsStack.Navigator>
  );
};

export default InsightsStackNavigator;