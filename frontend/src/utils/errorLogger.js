/**
 * Error logging utility for the Fashion Insight App
 * Provides centralized error handling and reporting
 */

import { redactSensitive } from './redact';

class ErrorLogger {
  constructor() {
    this.errors = [];
    this.maxErrors = 50; // Keep last 50 errors in memory
  }

  /**
   * Log an error with additional context
   * @param {Error} error - The error object
   * @param {string} context - Additional context about where the error occurred
   * @param {Object} additionalData - Additional data to log with the error
   */
  logError(error, context = 'Unknown', additionalData = {}) {
    const errorEntry = {
      timestamp: new Date().toISOString(),
      error: {
        message: error.message,
        stack: error.stack,
        name: error.name,
      },
      context,
      // Request/response bodies can hold passwords and tokens: never keep or
      // print them as sent.
      additionalData: redactSensitive(additionalData),
      userAgent: navigator.userAgent || 'Unknown',
      url: window.location ? window.location.href : 'React Native App',
    };

    // Add to local storage
    this.errors.push(errorEntry);
    
    // Keep only the last maxErrors
    if (this.errors.length > this.maxErrors) {
      this.errors = this.errors.slice(-this.maxErrors);
    }

    // Log to console in development
    if (__DEV__) {
      console.error('Error logged:', errorEntry);
    }

    // Send to external service in production
    if (!__DEV__) {
      this.sendToExternalService(errorEntry);
    }
  }

  /**
   * Log a network error
   * @param {Error} error - The network error
   * @param {string} url - The URL that failed
   * @param {string} method - The HTTP method
   * @param {number} statusCode - The HTTP status code
   */
  logNetworkError(error, url, method = 'GET', statusCode = null) {
    this.logError(error, 'Network Error', {
      url,
      method,
      statusCode,
      type: 'network',
    });
  }

  /**
   * Log an API error
   * @param {Error} error - The API error
   * @param {string} endpoint - The API endpoint
   * @param {Object} requestData - The request data
   * @param {Object} responseData - The response data
   */
  logApiError(error, endpoint, requestData = null, responseData = null) {
    this.logError(error, 'API Error', {
      endpoint,
      requestData,
      responseData,
      type: 'api',
    });
  }

  /**
   * Log a React component error
   * @param {Error} error - The React error
   * @param {string} componentName - The component name
   * @param {Object} componentProps - The component props
   * @param {string} errorInfo - Error boundary info
   */
  logComponentError(error, componentName, componentProps = null, errorInfo = null) {
    this.logError(error, `Component Error: ${componentName}`, {
      componentName,
      componentProps,
      errorInfo,
      type: 'component',
    });
  }

  /**
   * Send error to external logging service
   * @param {Object} errorEntry - The error entry to send
   */
  sendToExternalService(errorEntry) {
    // Example implementation - replace with your actual error reporting service
    // This could be Sentry, LogRocket, Bugsnag, etc.
    
    try {
      // Simulate sending to external service
      // In a real app, you would use the actual service SDK
      
      // Example with fetch:
      /*
      fetch('https://your-error-logging-service.com/api/errors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(errorEntry),
      });
      */
      
      console.log('Error would be sent to external service:', errorEntry);
    } catch (sendError) {
      console.error('Failed to send error to external service:', sendError);
    }
  }

  /**
   * Get all logged errors
   * @returns {Array} Array of error entries
   */
  getErrors() {
    return [...this.errors];
  }

  /**
   * Clear all logged errors
   */
  clearErrors() {
    this.errors = [];
  }

  /**
   * Get errors by type
   * @param {string} type - The error type to filter by
   * @returns {Array} Array of filtered error entries
   */
  getErrorsByType(type) {
    return this.errors.filter(error => error.additionalData?.type === type);
  }

  /**
   * Get recent errors (last N errors)
   * @param {number} count - Number of recent errors to get
   * @returns {Array} Array of recent error entries
   */
  getRecentErrors(count = 10) {
    return this.errors.slice(-count);
  }
}

// Create a singleton instance
const errorLogger = new ErrorLogger();

export default errorLogger;