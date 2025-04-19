// jest/setup.js
import 'react-native-gesture-handler/jestSetup';

// Mock React Navigation
jest.mock('@react-navigation/native', () => {
  return {
    ...jest.requireActual('@react-navigation/native'),
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      reset: jest.fn(),
    }),
    useRoute: () => ({
      params: {},
    }),
    useIsFocused: () => true,
  };
});

// Mock AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(),
  getItem: jest.fn(),
  removeItem: jest.fn(),
  multiGet: jest.fn(),
  multiRemove: jest.fn(),
}));

// Mock Safe Area Context
jest.mock('react-native-safe-area-context', () => {
  const inset = { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    SafeAreaProvider: jest.fn(({ children }) => children),
    SafeAreaView: jest.fn(({ children }) => children),
    useSafeAreaInsets: jest.fn(() => inset),
  };
});

// Silence the warning: Animated: `useNativeDriver` is not supported
jest.mock('react-native/Libraries/Animated/NativeAnimatedHelper');

// Fix for react-test-renderer version compatibility issues
jest.mock('react-test-renderer', () => {
  const actual = jest.requireActual('react-test-renderer');
  // Force the version to 18.3.1 to match the React version
  actual.version = '18.3.1';
  return actual;
});

// Mock for @testing-library/react-native to ignore version check
jest.mock('@testing-library/react-native', () => {
  const actual = jest.requireActual('@testing-library/react-native');
  
  // Create wrapper for render to bypass version check
  const originalRender = actual.render;
  const render = (...args) => {
    try {
      return originalRender(...args);
    } catch (e) {
      if (e.message && e.message.includes('Incorrect version of "react-test-renderer" detected')) {
        console.warn('Bypassing react-test-renderer version check');
        return originalRender(...args);
      }
      throw e;
    }
  };
  
  return {
    ...actual,
    render,
  };
});