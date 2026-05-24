/**
 * Error utility functions for common error handling scenarios
 */

import { Alert } from 'react-native';
import { ERROR_MESSAGES } from '../constants/errorMessages';

/**
 * Show a user-friendly error message based on error type
 * @param {Object} error - The error object
 * @param {Object} options - Options for customizing the error message
 */
export const showErrorAlert = (error, options = {}) => {
  const {
    title: initialTitle = 'Error',
    defaultMessage = ERROR_MESSAGES.GENERIC,
    onRetry = null,
    showRetry: initialShowRetry = true
  } = options;

  let message = defaultMessage;
  let title = initialTitle;
  let showRetry = initialShowRetry;
  let buttons = [];

  // Extract error message
  if (error?.response?.data?.message) {
    message = error.response.data.message;
  } else if (error?.message) {
    message = error.message;
  }

  // Determine error type and customize message
  const statusCode = error?.response?.status || error?.status;
  
  switch (statusCode) {
    case 503:
      message = 'Our AI service is temporarily busy. Please try again in a moment.';
      title = 'Service Temporarily Unavailable';
      break;
    case 401:
      message = 'Your session has expired. Please log in again.';
      title = 'Session Expired';
      showRetry = false;
      break;
    case 403:
      if (message.toLowerCase().includes('limit')) {
        title = 'Daily Limit Reached';
      } else {
        title = 'Access Denied';
      }
      showRetry = false;
      break;
    case 400:
      title = 'Invalid Request';
      showRetry = false;
      break;
  }

  // Add buttons
  buttons.push({ text: 'OK', style: 'cancel' });
  
  if (showRetry && onRetry) {
    buttons.push({ 
      text: 'Retry', 
      onPress: onRetry 
    });
  }

  Alert.alert(title, message, buttons);
};

/**
 * Show a success message
 */
export const showSuccessAlert = (message, title = 'Success') => {
  Alert.alert(title, message, [{ text: 'OK' }]);
};

/**
 * Show confirmation dialog
 */
export const showConfirmAlert = (message, onConfirm, options = {}) => {
  const {
    title = 'Confirm',
    confirmText = 'Yes',
    cancelText = 'Cancel'
  } = options;

  Alert.alert(
    title,
    message,
    [
      { text: cancelText, style: 'cancel' },
      { text: confirmText, onPress: onConfirm }
    ]
  );
};

/**
 * Check if error is a network error
 */
export const isNetworkError = (error) => {
  return error?.message === 'Network Error' || 
         error?.code === 'NETWORK_ERROR' ||
         !navigator.onLine;
};

/**
 * Check if error is a Claude API overload error
 */
export const isClaudeOverloadError = (error) => {
  const statusCode = error?.response?.status || error?.status;
  const errorData = error?.response?.data || error?.responseData || {};
  
  return statusCode === 503 && 
         (errorData.error === 'claude_api_error' || 
          errorData.message?.toLowerCase().includes('ai analysis service'));
};

/**
 * Get user-friendly error message
 */
export const getErrorMessage = (error) => {
  if (isClaudeOverloadError(error)) {
    return 'Our AI service is experiencing high demand. Please try again in a moment.';
  }
  
  if (isNetworkError(error)) {
    return 'Please check your internet connection and try again.';
  }
  
  const statusCode = error?.response?.status || error?.status;
  const message = error?.response?.data?.message || error?.message;
  
  switch (statusCode) {
    case 401:
      return 'Your session has expired. Please log in again.';
    case 403:
      return message || 'You do not have permission to perform this action.';
    case 404:
      return 'The requested resource could not be found.';
    case 429:
      return 'Too many requests. Please wait a moment and try again.';
    case 500:
      return 'Server error. Please try again later.';
    default:
      return message || ERROR_MESSAGES.GENERIC;
  }
};

/**
 * Sanitize an error object for safe navigation params.
 * Extracts only serializable, safe-to-share fields.
 */
export const sanitizeError = (error) => {
  if (!error) return { message: 'Unknown error' };

  const rawMessage = error?.message;
  const sanitized = {
    message: typeof rawMessage === 'string'
      ? rawMessage
      : (rawMessage?.message || String(rawMessage || 'Unknown error')),
  };

  if (error?.response?.status) {
    sanitized.status = error.response.status;
  }

  if (error?.response?.data) {
    const data = error.response.data;
    if (typeof data === 'string') {
      sanitized.data = data;
    } else if (typeof data === 'object') {
      sanitized.data = {};
      if (data.detail) {
        if (typeof data.detail === 'string') {
          sanitized.data.detail = data.detail;
        } else if (typeof data.detail === 'object' && data.detail !== null) {
          // Spread structured error fields (message, error, feature, upgrade_message, etc.)
          Object.assign(sanitized.data, data.detail);
        }
      }
      if (data.error) sanitized.data.error = String(data.error);
      if (data.message) sanitized.data.message = String(data.message);
    }
  }

  if (error?.code) {
    sanitized.code = error.code;
  }

  return sanitized;
};

export default {
  showErrorAlert,
  showSuccessAlert,
  showConfirmAlert,
  isNetworkError,
  isClaudeOverloadError,
  getErrorMessage,
  sanitizeError
};