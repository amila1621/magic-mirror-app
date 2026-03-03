import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SCREENS } from '../constants/routes';

// Import insight screens
import GeneralInsightsScreen from '../screens/insights/GeneralInsightsScreen';
import InsightsScreen from '../screens/insights/InsightsScreen';
import QuickScoreScreen from '../screens/insights/QuickScoreScreen';
import DetailedAnalysisLoadingScreen from '../screens/insights/DetailedAnalysisLoadingScreen';
import DetailedAnalysisScreen from '../screens/insights/DetailedAnalysisScreen';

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

      {/* Phase 1 — Feature-based AI analysis screens */}
      <InsightsStack.Screen
        name={SCREENS.QUICK_SCORE}
        component={QuickScoreScreen}
      />
      <InsightsStack.Screen
        name={SCREENS.DETAILED_ANALYSIS_LOADING}
        component={DetailedAnalysisLoadingScreen}
        options={{ gestureEnabled: false }}
      />
      <InsightsStack.Screen
        name={SCREENS.DETAILED_ANALYSIS}
        component={DetailedAnalysisScreen}
      />
    </InsightsStack.Navigator>
  );
};

export default InsightsStackNavigator;