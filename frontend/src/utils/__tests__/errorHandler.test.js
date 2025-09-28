/**
 * Tests for the error handling utilities
 * Simple test to verify error handling logic
 */

// Mock React Native Alert
jest.mock('react-native', () => ({
  Alert: {
    alert: jest.fn()
  }
}));

// Mock error logger
jest.mock('../errorLogger', () => ({
  logApiError: jest.fn()
}));

import { Alert } from 'react-native';
import ErrorHandler from '../errorHandler';
import { showErrorAlert, isClaudeOverloadError, getErrorMessage } from '../errorUtils';

describe('Error Handling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ErrorHandler', () => {
    test('handles 503 Claude API error correctly', () => {
      const error = {
        status: 503,
        responseData: {
          error: 'claude_api_error',
          message: 'AI analysis service is currently unavailable. Please try again later.'
        }
      };

      const result = ErrorHandler.handleApiError(error);
      
      expect(result.handled).toBe(true);
      expect(result.userMessage).toContain('AI service overloaded');
      expect(Alert.alert).toHaveBeenCalled();
    });

    test('handles 400 validation error correctly', () => {
      const error = {
        status: 400,
        responseData: {
          message: 'Validation failed',
          errors: {
            email: ['Email is required']
          }
        }
      };

      const result = ErrorHandler.handleApiError(error);
      
      expect(result.handled).toBe(true);
      expect(result.actionTaken).toBe('validation_error_shown');
      expect(Alert.alert).toHaveBeenCalled();
    });

    test('handles 401 unauthorized correctly', () => {
      const error = {
        status: 401,
        responseData: {
          message: 'Unauthorized'
        }
      };

      const mockNavigation = {
        navigate: jest.fn()
      };

      const result = ErrorHandler.handleApiError(error, {}, mockNavigation);
      
      expect(result.handled).toBe(true);
      expect(result.actionTaken).toBe('redirect_to_login');
      expect(Alert.alert).toHaveBeenCalled();
    });
  });

  describe('errorUtils', () => {
    test('showErrorAlert displays appropriate message for 503 error', () => {
      const error = {
        status: 503,
        responseData: {
          error: 'claude_api_error'
        }
      };

      showErrorAlert(error);
      
      expect(Alert.alert).toHaveBeenCalledWith(
        'Service Temporarily Unavailable',
        'Our AI service is temporarily busy. Please try again in a moment.',
        expect.any(Array)
      );
    });

    test('isClaudeOverloadError correctly identifies Claude API errors', () => {
      const claudeError = {
        status: 503,
        responseData: {
          error: 'claude_api_error'
        }
      };

      const regularError = {
        status: 500,
        responseData: {
          message: 'Internal server error'
        }
      };

      expect(isClaudeOverloadError(claudeError)).toBe(true);
      expect(isClaudeOverloadError(regularError)).toBe(false);
    });

    test('getErrorMessage returns appropriate message for different error types', () => {
      const claudeError = {
        status: 503,
        responseData: { error: 'claude_api_error' }
      };

      const networkError = {
        message: 'Network Error'
      };

      const sessionError = {
        status: 401
      };

      expect(getErrorMessage(claudeError)).toContain('AI service is experiencing high demand');
      expect(getErrorMessage(networkError)).toContain('check your internet connection');
      expect(getErrorMessage(sessionError)).toContain('session has expired');
    });
  });
});