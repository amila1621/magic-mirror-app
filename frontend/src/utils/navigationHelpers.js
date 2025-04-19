// Navigation helper utilities for Fashion Insight App
import { CommonActions } from '@react-navigation/native';

/**
 * Reset navigation to a specific route
 * @param {object} navigation - Navigation object
 * @param {string} routeName - Route name to reset to
 */
export const resetToRoute = (navigation, routeName) => {
  navigation.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [{ name: routeName }]
    })
  );
};

/**
 * Navigate to outfit details from anywhere in the app
 * @param {object} navigation - Navigation object
 * @param {string} outfitId - ID of the outfit to view
 */
export const navigateToOutfitDetails = (navigation, outfitId) => {
  navigation.navigate('Insights', {
    screen: 'InsightDetails',
    params: { outfitId }
  });
};

/**
 * Navigate to subscription screen from anywhere in the app
 * @param {object} navigation - Navigation object
 */
export const navigateToSubscription = (navigation) => {
  navigation.navigate('Profile', {
    screen: 'Subscription'
  });
};

/**
 * Navigate to camera for outfit analysis
 * @param {object} navigation - Navigation object
 */
export const navigateToCamera = (navigation) => {
  navigation.navigate('Camera');
};

/**
 * Navigate back or to home if can't go back
 * @param {object} navigation - Navigation object
 */
export const goBackOrHome = (navigation) => {
  if (navigation.canGoBack()) {
    navigation.goBack();
  } else {
    navigation.navigate('Home');
  }
};