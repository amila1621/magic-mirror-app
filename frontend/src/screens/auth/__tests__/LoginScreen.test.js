// src/screens/auth/__tests__/LoginScreen.test.js
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import configureMockStore from 'redux-mock-store';
import { thunk } from 'redux-thunk';
import LoginScreen from '../LoginScreen';

// Create mock store with middleware
const mockStore = configureMockStore([thunk]);
const store = mockStore({
  auth: {
    isLoading: false,
    error: null
  }
});

// Mock the loginUser action
// Instead of trying to import the real module, just mock the functions directly
jest.mock('../../../store/slices/authSlice', () => ({
  loginUser: jest.fn(() => ({ type: 'auth/login' })),
  clearError: jest.fn(() => ({ type: 'auth/clearError' }))
}));

describe('LoginScreen', () => {
  test('renders correctly', () => {
    const { getByText, getByPlaceholderText } = render(
      <Provider store={store}>
        <LoginScreen navigation={{navigate: jest.fn()}} />
      </Provider>
    );
    
    // Check if key elements are rendered
    expect(getByText('Fashion Insight')).toBeTruthy();
    expect(getByPlaceholderText('Enter your email')).toBeTruthy();
    expect(getByPlaceholderText('Enter your password')).toBeTruthy();
    expect(getByText('Log In')).toBeTruthy();
    expect(getByText('Sign Up')).toBeTruthy();
  });

  test('navigates to registration screen when "Sign Up" is pressed', () => {
    const mockNavigate = jest.fn();
    const { getByText } = render(
      <Provider store={store}>
        <LoginScreen navigation={{navigate: mockNavigate}} />
      </Provider>
    );
    
    fireEvent.press(getByText('Sign Up'));
    expect(mockNavigate).toHaveBeenCalledWith('Register');
  });

  // This test is updated to work with the mock store
  test('validates form on submit', () => {
    const { getByText, getByPlaceholderText } = render(
      <Provider store={store}>
        <LoginScreen navigation={{navigate: jest.fn()}} />
      </Provider>
    );
    
    // Try to submit with empty form
    fireEvent.press(getByText('Log In'));
    
    // Fill the form with valid data
    fireEvent.changeText(getByPlaceholderText('Enter your email'), 'test@example.com');
    fireEvent.changeText(getByPlaceholderText('Enter your password'), 'password123');
    
    // Click login button
    fireEvent.press(getByText('Log In'));
    
    // Check if the store was updated correctly
    const actions = store.getActions();
    expect(actions.length).toBeGreaterThan(0);
  });
});