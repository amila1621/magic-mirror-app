/**
 * Enhanced Error Handler for Fashion Insight App
 * Provides better user experience with different HTTP status codes
 */

import { Alert } from 'react-native';
import errorLogger from './errorLogger';
import Logger from '../utils/logger';
import { SCREENS } from '../constants/routes';
import { ERROR_MESSAGES } from '../constants/errorMessages';

class ErrorHandler {
  /**
   * Handle API errors with appropriate user messages and actions
   * @param {Object} error - The error object from axios or fetch
   * @param {Object} context - Additional context (endpoint, component, etc.)
   * @param {Object} navigation - React Navigation object for redirects
   * @param {Function} retryCallback - Optional callback for retry functionality
   * @returns {Object} - Error handling result with user message and action taken
   */
  static handleApiError(error, context = {}, navigation = null, retryCallback = null) {
    const { endpoint = 'Unknown', component = 'Unknown' } = context;
    
    // Log the error for debugging
    errorLogger.logApiError(error, endpoint, context.requestData, error.response?.data);
    
    // Extract status code and error details
    const statusCode = error.response?.status || error.status || 0;
    const errorData = error.response?.data || error.responseData || {};
    const errorMessage = errorData.message || error.message || 'Unknown error occurred';
    
    Logger.log(`Error Handler - Status: ${statusCode}, Message: ${errorMessage}`, error);
    
    switch (statusCode) {
      case 400:
        return this.handleBadRequest(errorMessage, errorData, retryCallback);
        
      case 401:
        return this.handleUnauthorized(errorMessage, navigation);
        
      case 403:
        return this.handleForbidden(errorMessage, errorData, navigation);
        
      case 404:
        return this.handleNotFound(errorMessage, endpoint);
        
      case 429:
        return this.handleRateLimit(errorMessage, retryCallback);
        
      case 500:
        return this.handleServerError(errorMessage, retryCallback);
        
      case 503:
        return this.handleServiceUnavailable(errorMessage, errorData, retryCallback);
        
      default:
        if (!statusCode || statusCode === 0) {
          return this.handleNetworkError(error, retryCallback);
        }
        return this.handleUnknownError(statusCode, errorMessage, retryCallback);
    }
  }
  
  /**
   * Handle 400 Bad Request errors (validation errors)
   */
  static handleBadRequest(message, errorData, retryCallback) {
    const title = 'Invalid Request';
    
    // Check if it's a validation error with specific field errors
    if (errorData.errors && typeof errorData.errors === 'object') {
      const fieldErrors = Object.values(errorData.errors).flat().join('\n');
      const fullMessage = `${message}\n\nDetails:\n${fieldErrors}`;
      
      Alert.alert(title, fullMessage, [{ text: 'OK' }]);
    } else {
      Alert.alert(title, message || 'Please check your input and try again.', [
        { text: 'OK' }
      ]);
    }
    
    return {
      handled: true,
      userMessage: message,
      actionTaken: 'validation_error_shown'
    };
  }
  
  /**
   * Handle 401 Unauthorized errors (expired session)
   */
  static handleUnauthorized(message, navigation) {
    Alert.alert(
      'Session Expired',
      'Your session has expired. Please log in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Log In', 
          onPress: () => {
            if (navigation) {
              // Import auth store dynamically to avoid circular imports
              import('../store/zustand/authStore').then(({ default: useAuthStore }) => {
                useAuthStore.getState().logout();
                navigation.navigate(SCREENS.LOGIN);
              });
            }
          }
        }
      ]
    );
    
    return {
      handled: true,
      userMessage: 'Session expired',
      actionTaken: 'redirect_to_login'
    };
  }
  
  /**
   * Handle 403 Forbidden errors (permissions, limits)
   */
  static handleForbidden(message, errorData, navigation) {
    // Check if it's a daily limit error
    if (message.toLowerCase().includes('limit') || message.toLowerCase().includes('quota')) {
      Alert.alert(
        'Daily Limit Reached',
        message,
        [
          { text: 'OK' },
          { 
            text: 'Upgrade', 
            onPress: () => {
              if (navigation) {
                navigation.navigate(SCREENS.SUBSCRIPTION);
              }
            }
          }
        ]
      );
      
      return {
        handled: true,
        userMessage: 'Daily limit reached',
        actionTaken: 'upgrade_option_shown'
      };
    }
    
    // General permission error
    Alert.alert(
      'Access Denied',
      message || 'You do not have permission to perform this action.',
      [{ text: 'OK' }]
    );
    
    return {
      handled: true,
      userMessage: message,
      actionTaken: 'permission_error_shown'
    };
  }
  
  /**
   * Handle 404 Not Found errors
   */
  static handleNotFound(message, endpoint) {
    Alert.alert(
      'Not Found',
      'The requested resource could not be found. Please try again.',
      [{ text: 'OK' }]
    );
    
    return {
      handled: true,
      userMessage: 'Resource not found',
      actionTaken: 'not_found_shown'
    };
  }
  
  /**
   * Handle 429 Rate Limit errors
   */
  static handleRateLimit(message, retryCallback) {
    Alert.alert(
      'Too Many Requests',
      'You are sending requests too quickly. Please wait a moment and try again.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Retry in 30s', 
          onPress: () => {
            if (retryCallback) {
              setTimeout(() => {
                retryCallback();
              }, 30000); // Wait 30 seconds
            }
          }
        }
      ]
    );
    
    return {
      handled: true,
      userMessage: 'Rate limit exceeded',
      actionTaken: 'retry_scheduled'
    };
  }
  
  /**
   * Handle 500 Server Error
   */
  static handleServerError(message, retryCallback) {
    Alert.alert(
      'Server Error',
      ERROR_MESSAGES.SERVER,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Retry', 
          onPress: () => {
            if (retryCallback) {
              retryCallback();
            }
          }
        }
      ]
    );
    
    return {
      handled: true,
      userMessage: 'Server error',
      actionTaken: 'retry_option_shown'
    };
  }
  
  /**
   * Handle 503 Service Unavailable (Claude API overload)
   */
  static handleServiceUnavailable(message, errorData, retryCallback) {
    const isClaudeAPIError = errorData.error === 'claude_api_error' || 
                           message.toLowerCase().includes('ai analysis service');
    
    if (isClaudeAPIError) {
      Alert.alert(
        'AI Service Temporarily Unavailable',
        'Our AI analysis service is experiencing high demand and is temporarily unavailable. Please try again in a few moments.',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Retry', 
            onPress: () => {
              if (retryCallback) {
                // Add a small delay before retry
                setTimeout(() => {
                  retryCallback();
                }, 2000);
              }
            }
          },
          {
            text: 'Retry in 1 min',
            onPress: () => {
              if (retryCallback) {
                setTimeout(() => {
                  retryCallback();
                }, 60000); // Wait 1 minute
              }
            }
          }
        ]
      );
    } else {
      Alert.alert(
        'Service Unavailable',
        'The service is temporarily unavailable. Please try again later.',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Retry', 
            onPress: () => {
              if (retryCallback) {
                retryCallback();
              }
            }
          }
        ]
      );
    }
    
    return {
      handled: true,
      userMessage: isClaudeAPIError ? 'AI service overloaded' : 'Service unavailable',
      actionTaken: 'retry_options_shown'
    };
  }
  
  /**
   * Handle network errors (no internet, connection timeout)
   */
  static handleNetworkError(error, retryCallback) {
    const isNetworkError = error.message === 'Network Error' || 
                          error.code === 'NETWORK_ERROR' ||
                          !navigator.onLine;
    
    if (isNetworkError) {
      Alert.alert(
        'Connection Problem',
        'Please check your internet connection and try again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Retry', 
            onPress: () => {
              if (retryCallback) {
                retryCallback();
              }
            }
          }
        ]
      );
    } else {
      Alert.alert(
        'Connection Error',
        'Unable to connect to the server. Please try again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Retry', 
            onPress: () => {
              if (retryCallback) {
                retryCallback();
              }
            }
          }
        ]
      );
    }
    
    return {
      handled: true,
      userMessage: 'Network error',
      actionTaken: 'retry_option_shown'
    };
  }
  
  /**
   * Handle unknown errors
   */
  static handleUnknownError(statusCode, message, retryCallback) {
    Alert.alert(
      'Unexpected Error',
      `An unexpected error occurred${statusCode ? ` (${statusCode})` : ''}. Please try again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Retry', 
          onPress: () => {
            if (retryCallback) {
              retryCallback();
            }
          }
        }
      ]
    );
    
    return {
      handled: true,
      userMessage: `Unknown error (${statusCode})`,
      actionTaken: 'retry_option_shown'
    };
  }
  
  /**
   * Quick helper for outfit analysis errors specifically
   */
  static handleOutfitAnalysisError(error, navigation, retryCallback) {
    return this.handleApiError(
      error,
      {
        endpoint: '/outfits/analyze',
        component: 'PhotoPreviewScreen'
      },
      navigation,
      retryCallback
    );
  }
  
  /**
   * Quick helper for authentication errors specifically
   */
  static handleAuthError(error, navigation) {
    return this.handleApiError(
      error,
      {
        endpoint: '/auth',
        component: 'AuthScreen'
      },
      navigation
    );
  }
  
  /**
   * Show a simple success message
   */
  static showSuccess(title, message) {
    Alert.alert(title, message, [{ text: 'OK' }]);
  }
  
  /**
   * Show a simple info message
   */
  static showInfo(title, message, callback = null) {
    Alert.alert(title, message, [{ text: 'OK', onPress: callback }]);
  }
}

export default ErrorHandler;