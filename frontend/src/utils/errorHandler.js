// Error handling utilities for the Fashion Insight App
import { Alert } from 'react-native';

/**
 * Maps API error codes to user-friendly messages
 * @type {Object}
 */
const ERROR_MESSAGES = {
  // Authentication errors
  'auth/invalid-email': 'The email address is not valid.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'No account found with this email.',
  'auth/wrong-password': 'The password is incorrect.',
  'auth/email-already-in-use': 'This email is already in use.',
  'auth/weak-password': 'The password is too weak.',
  'auth/expired-token': 'Your session has expired. Please log in again.',
  
  // Network errors
  'network-error': 'Unable to connect to the server. Please check your internet connection.',
  'timeout': 'The request timed out. Please try again.',
  
  // Server errors
  'server-error': 'Something went wrong on our end. Please try again later.',
  
  // Subscription errors
  'subscription/limit-reached': 'You\'ve reached your daily limit. Upgrade to Premium for unlimited analyses.',
  'subscription/payment-failed': 'Your payment could not be processed. Please check your payment method.',
  
  // Camera errors
  'camera/permission-denied': 'Camera permission is required to analyze outfits.',
  'camera/not-available': 'Camera is not available on this device.',
  
  // Image errors
  'image/too-large': 'The image is too large. Please choose a smaller image.',
  'image/invalid-format': 'Invalid image format. Please use JPEG or PNG.',
  'image/processing-failed': 'Failed to process the image. Please try again.',
  
  // Analysis errors
  'analysis/no-outfit-detected': 'No outfit detected in the image. Please try a different photo.',
  'analysis/failed': 'Failed to analyze the outfit. Please try again.',
  
  // Default error
  'default': 'Something went wrong. Please try again.'
};

/**
 * Gets a user-friendly error message from an error object
 * @param {Error|Object|string} error - The error object, code or message
 * @return {string} - User-friendly error message
 */
export const getErrorMessage = (error) => {
  // Handle different error formats
  let errorCode = 'default';
  
  if (typeof error === 'string') {
    errorCode = error;
  } else if (error && error.code) {
    errorCode = error.code;
  } else if (error && error.message) {
    return error.message; // Use the error message directly if available
  }
  
  // Look up the error message or use a default
  return ERROR_MESSAGES[errorCode] || ERROR_MESSAGES.default;
};

/**
 * Handles an error by logging it and optionally showing an alert
 * @param {Error|Object|string} error - The error object
 * @param {string} context - The context where the error occurred
 * @param {boolean} showAlert - Whether to show an alert to the user
 * @param {Function} callback - Optional callback to run after handling the error
 */
export const handleError = (error, context = 'App', showAlert = true, callback) => {
  // Get the error message
  const errorMessage = getErrorMessage(error);
  
  // Log the error for debugging
  console.error(`[${context}] Error:`, error);
  
  // Show an alert if requested
  if (showAlert) {
    Alert.alert(
      'Error',
      errorMessage,
      [{ text: 'OK', onPress: callback }]
    );
  } else if (callback) {
    callback();
  }
  
  // Return the error message for potential additional handling
  return errorMessage;
};

/**
 * Wraps async functions with error handling
 * @param {Function} fn - The async function to wrap
 * @param {Object} options - Options for error handling
 * @return {Function} - Wrapped function with error handling
 */
export const withErrorHandling = (fn, options = {}) => {
  const { context, showAlert = true, callback } = options;
  
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (error) {
      handleError(error, context, showAlert, callback);
      return null;
    }
  };
};

/**
 * Checks if an error is related to network connectivity
 * @param {Error|Object} error - The error to check
 * @return {boolean} - Whether the error is a network error
 */
export const isNetworkError = (error) => {
  if (!error) return false;
  
  // Check common network error patterns
  const errorString = String(error).toLowerCase();
  const networkErrorPatterns = [
    'network error',
    'network request failed',
    'internet connection',
    'timeout',
    'cannot connect to host',
    'offline'
  ];
  
  return networkErrorPatterns.some(pattern => errorString.includes(pattern));
};

/**
 * Checks if an error indicates a user needs to upgrade their subscription
 * @param {Error|Object} error - The error to check
 * @return {boolean} - Whether the error is subscription-related
 */
export const isSubscriptionLimitError = (error) => {
  const code = error && error.code ? error.code : '';
  return code === 'subscription/limit-reached';
};

export default {
  getErrorMessage,
  handleError,
  withErrorHandling,
  isNetworkError,
  isSubscriptionLimitError
};