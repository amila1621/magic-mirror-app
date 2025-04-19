// Error handling utilities for the Fashion Insight App
import { Alert } from 'react-native';
import { API_CONFIG } from '../constants/config';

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
  'subscription/payment-failed': 'There was an issue processing your payment.',
  'subscription/already-exists': 'You already have an active subscription.',
  
  // Upload errors
  'upload/file-too-large': 'The file is too large. Maximum size is 5MB.',
  'upload/invalid-type': 'The file type is not supported.',
  
  // Generic errors
  'permission-denied': 'You do not have permission to perform this action.',
  'not-found': 'The requested resource was not found.',
  'invalid-request': 'The request was invalid. Please try again.',
};

/**
 * Check if an error is a network error
 * @param {Error} error - The error to check
 * @returns {boolean} - Whether the error is a network error
 */
export const isNetworkError = (error) => {
  return !error.response && !error.request?.status && error.code !== 'ECONNABORTED';
};

/**
 * Format API error for display
 * @param {Error} error - The error to format
 * @returns {string} - User-friendly error message
 */
export const formatApiError = (error) => {
  // Handle standard error objects with code
  if (error.code && ERROR_MESSAGES[error.code]) {
    return ERROR_MESSAGES[error.code];
  }
  
  // Handle error objects with message
  if (error.message) {
    return error.message;
  }
  
  // Default error message
  return 'An unexpected error occurred. Please try again.';
};

/**
 * Handle error, log it, and optionally show an alert
 * @param {Error} error - The error to handle
 * @param {string} context - Where the error occurred
 * @param {boolean} [showAlert=false] - Whether to show an alert dialog
 * @returns {string} - Formatted error message
 */
export const handleError = (error, context = 'App', showAlert = false) => {
  // Format error for display
  const errorMessage = formatApiError(error);
  
  // Log the error (with more details in development)
  if (__DEV__) {
    console.error(`[${context} Error]`, error);
  } else {
    // In production, log less detailed error for privacy
    console.error(`[${context} Error]: ${errorMessage}`);
    
    // Here you would also log to a remote error tracking service
    // like Sentry, Firebase Crashlytics, etc.
  }
  
  // Show alert if requested
  if (showAlert) {
    Alert.alert(
      'Error',
      errorMessage,
      [{ text: 'OK' }]
    );
  }
  
  return errorMessage;
};

/**
 * Utility function to safely handle errors in async functions
 * @param {Function} fn - Async function to execute
 * @param {Object} errorConfig - Error handling configuration
 * @param {string} errorConfig.context - Context for error messages
 * @param {boolean} errorConfig.showAlert - Whether to show an alert on error
 * @param {Function} errorConfig.onError - Callback on error
 * @returns {Promise} - Promise resolving to function result or null on error
 */
export const withErrorHandling = async (fn, { context = 'App', showAlert = false, onError = null } = {}) => {
  try {
    return await fn();
  } catch (error) {
    const errorMessage = handleError(error, context, showAlert);
    
    if (onError && typeof onError === 'function') {
      onError(error, errorMessage);
    }
    
    return null;
  }
};

export default {
  handleError,
  isNetworkError,
  formatApiError,
  withErrorHandling
};