import { renderHook, act } from '@testing-library/react-native';
import useAuthStore from '../zustand/authStore';

// Mock secure storage
jest.mock('../../utils/secureZustandStorage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve(true)),
  removeItem: jest.fn(() => Promise.resolve(true)),
}));

describe('authStore', () => {
  beforeEach(() => {
    // Reset store state
    useAuthStore.setState({
      isLoggedIn: false,
      user: null,
      token: null,
      isLoading: false,
      error: null,
    });
  });

  it('should have initial state', () => {
    const { result } = renderHook(() => useAuthStore());
    
    expect(result.current.isLoggedIn).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('should handle login start', () => {
    const { result } = renderHook(() => useAuthStore());
    
    act(() => {
      result.current.loginStart();
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.error).toBeNull();
  });

  it('should handle login success', () => {
    const { result } = renderHook(() => useAuthStore());
    
    const userData = {
      user: {
        id: 1,
        name: 'Test User',
        email: 'test@example.com',
        subscription_type: 'premium',
      },
      token: 'test-token',
    };

    act(() => {
      result.current.loginSuccess(userData);
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.isLoggedIn).toBe(true);
    expect(result.current.user).toEqual({
      ...userData.user,
      subscription: 'premium',
    });
    expect(result.current.token).toBe('test-token');
    expect(result.current.error).toBeNull();
  });

  it('should handle login failure', () => {
    const { result } = renderHook(() => useAuthStore());
    
    act(() => {
      result.current.loginFailure('Login failed');
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('Login failed');
  });

  it('should handle logout', async () => {
    const { result } = renderHook(() => useAuthStore());
    
    // First login
    act(() => {
      result.current.loginSuccess({
        user: { id: 1, name: 'Test User' },
        token: 'test-token',
      });
    });

    // Then logout
    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isLoggedIn).toBe(false);
    expect(result.current.user).toBeNull();
    expect(result.current.token).toBeNull();
  });

  it('should handle register success', () => {
    const { result } = renderHook(() => useAuthStore());
    
    const userData = {
      user: {
        id: 1,
        name: 'Test User',
        email: 'test@example.com',
        subscription_type: 'free',
      },
      token: 'test-token',
    };

    act(() => {
      result.current.registerSuccess(userData);
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.isLoggedIn).toBe(true);
    expect(result.current.user).toEqual({
      ...userData.user,
      subscription: 'free',
    });
    expect(result.current.token).toBe('test-token');
  });

  it('should handle register failure', () => {
    const { result } = renderHook(() => useAuthStore());
    
    act(() => {
      result.current.registerFailure('Registration failed');
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBe('Registration failed');
  });

  it('should clear errors', () => {
    const { result } = renderHook(() => useAuthStore());
    
    // Set error first
    act(() => {
      result.current.loginFailure('Some error');
    });

    // Clear error
    act(() => {
      result.current.clearErrors();
    });

    expect(result.current.error).toBeNull();
  });

  it('should update user data', () => {
    const { result } = renderHook(() => useAuthStore());
    
    // Login first
    act(() => {
      result.current.loginSuccess({
        user: { id: 1, name: 'Test User', subscription_type: 'free' },
        token: 'test-token',
      });
    });

    // Update user
    act(() => {
      result.current.updateUser({
        name: 'Updated User',
        subscription_type: 'premium',
      });
    });

    expect(result.current.user.name).toBe('Updated User');
    expect(result.current.user.subscription).toBe('premium');
  });

  it('should map subscription_type to subscription', () => {
    const { result } = renderHook(() => useAuthStore());
    
    const userData = {
      user: {
        id: 1,
        name: 'Test User',
        subscription_type: 'premium',
      },
      token: 'test-token',
    };

    act(() => {
      result.current.loginSuccess(userData);
    });

    expect(result.current.user.subscription).toBe('premium');
  });

  it('should default to free subscription when none provided', () => {
    const { result } = renderHook(() => useAuthStore());
    
    const userData = {
      user: {
        id: 1,
        name: 'Test User',
      },
      token: 'test-token',
    };

    act(() => {
      result.current.loginSuccess(userData);
    });

    expect(result.current.user.subscription).toBe('free');
  });
});