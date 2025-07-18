import React from 'react';
import { View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import { COLORS, TYPOGRAPHY, SPACING } from '../tokens';

const Loading = ({
  size = 'large',
  color = COLORS.primary,
  text,
  overlay = false,
  style,
  textStyle,
  ...props
}) => {
  const containerStyles = [
    styles.container,
    overlay && styles.overlay,
    style,
  ];

  const textStyles = [
    styles.text,
    textStyle,
  ];

  return (
    <View style={containerStyles}>
      <ActivityIndicator
        size={size}
        color={color}
        {...props}
      />
      {text && (
        <Text style={textStyles}>
          {text}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.lg,
  },
  
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.overlay,
    zIndex: 1000,
  },
  
  text: {
    fontSize: TYPOGRAPHY.fontSize.base,
    fontFamily: TYPOGRAPHY.fontFamily.primary,
    color: COLORS.text.secondary,
    marginTop: SPACING.md,
    textAlign: 'center',
  },
});

export default Loading;