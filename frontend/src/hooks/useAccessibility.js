import { useState, useEffect, useCallback } from 'react';
import { AccessibilityInfo } from 'react-native';
import { 
  isScreenReaderEnabled, 
  isReduceMotionEnabled,
  announceForAccessibility
} from '../utils/accessibility';

export const useAccessibility = () => {
  const [isScreenReader, setIsScreenReader] = useState(false);
  const [isReduceMotion, setIsReduceMotion] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const checkAccessibilitySettings = async () => {
      try {
        const [screenReader, reduceMotion] = await Promise.all([
          isScreenReaderEnabled(),
          isReduceMotionEnabled()
        ]);

        if (isMounted) {
          setIsScreenReader(screenReader);
          setIsReduceMotion(reduceMotion);
          setIsLoading(false);
        }
      } catch (error) {
        console.warn('Error checking accessibility settings:', error);
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    checkAccessibilitySettings();

    // Listen for accessibility changes
    const screenReaderChangedHandler = (enabled) => {
      if (isMounted) {
        setIsScreenReader(enabled);
      }
    };

    const reduceMotionChangedHandler = (enabled) => {
      if (isMounted) {
        setIsReduceMotion(enabled);
      }
    };

    const screenReaderSubscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      screenReaderChangedHandler
    );

    const reduceMotionSubscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      reduceMotionChangedHandler
    );

    return () => {
      isMounted = false;
      screenReaderSubscription?.remove();
      reduceMotionSubscription?.remove();
    };
  }, []);

  const announce = useCallback((message) => {
    announceForAccessibility(message);
  }, []);

  return {
    isScreenReader,
    isReduceMotion,
    isLoading,
    announce,
  };
};

export const useScreenReader = () => {
  const { isScreenReader, isLoading } = useAccessibility();
  return { isScreenReader, isLoading };
};

export const useReduceMotion = () => {
  const { isReduceMotion, isLoading } = useAccessibility();
  return { isReduceMotion, isLoading };
};

export const useAnnouncement = () => {
  const { announce } = useAccessibility();
  return announce;
};

export default useAccessibility;