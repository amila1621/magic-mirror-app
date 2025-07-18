import React, { useEffect, useRef } from 'react';
import { View, SafeAreaView, StyleSheet, AccessibilityInfo } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { COLORS } from '../constants/colors';
import { announceForAccessibility } from '../utils/accessibility';

const AccessibleScreen = ({ 
  children, 
  title, 
  announcement,
  style,
  contentStyle,
  useSafeArea = true,
  ...props 
}) => {
  const screenRef = useRef(null);

  // Announce screen title when focused
  useFocusEffect(
    React.useCallback(() => {
      if (announcement) {
        // Small delay to ensure screen is fully rendered
        setTimeout(() => {
          announceForAccessibility(announcement);
        }, 500);
      } else if (title) {
        setTimeout(() => {
          announceForAccessibility(`${title} screen`);
        }, 500);
      }
    }, [title, announcement])
  );

  // Auto-focus screen for screen readers
  useEffect(() => {
    if (screenRef.current) {
      AccessibilityInfo.setAccessibilityFocus(screenRef.current);
    }
  }, []);

  const Container = useSafeArea ? SafeAreaView : View;

  return (
    <Container 
      ref={screenRef}
      style={[styles.container, style]}
      accessibilityLabel={title}
      accessibilityRole="main"
      {...props}
    >
      <View style={[styles.content, contentStyle]}>
        {children}
      </View>
    </Container>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    flex: 1,
  },
});

export default AccessibleScreen;