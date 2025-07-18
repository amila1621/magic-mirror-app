import React, { createContext, useContext, useRef, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

const FocusContext = createContext();

export const useFocus = () => {
  const context = useContext(FocusContext);
  if (!context) {
    throw new Error('useFocus must be used within a FocusProvider');
  }
  return context;
};

export const FocusProvider = ({ children }) => {
  const focusStack = useRef([]);
  const currentFocus = useRef(null);

  const setFocus = (elementRef, delay = 100) => {
    if (elementRef && elementRef.current) {
      setTimeout(() => {
        try {
          AccessibilityInfo.setAccessibilityFocus(elementRef.current);
          currentFocus.current = elementRef;
        } catch (error) {
          console.warn('Error setting accessibility focus:', error);
        }
      }, delay);
    }
  };

  const pushFocus = (elementRef) => {
    if (currentFocus.current) {
      focusStack.current.push(currentFocus.current);
    }
    setFocus(elementRef);
  };

  const popFocus = () => {
    if (focusStack.current.length > 0) {
      const previousFocus = focusStack.current.pop();
      setFocus(previousFocus);
    }
  };

  const clearFocus = () => {
    focusStack.current = [];
    currentFocus.current = null;
  };

  const contextValue = {
    setFocus,
    pushFocus,
    popFocus,
    clearFocus,
    currentFocus: currentFocus.current,
  };

  return (
    <FocusContext.Provider value={contextValue}>
      {children}
    </FocusContext.Provider>
  );
};

export default FocusProvider;