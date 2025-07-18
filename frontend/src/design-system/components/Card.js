import React from 'react';
import { View, StyleSheet } from 'react-native';
import { COLORS, SPACING, RADIUS, SHADOWS } from '../tokens';

const Card = ({
  children,
  variant = 'elevated',
  padding = 'md',
  style,
  ...props
}) => {
  const cardStyles = [
    styles.base,
    styles[variant],
    styles[`padding_${padding}`],
    style,
  ];

  return (
    <View style={cardStyles} {...props}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  base: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
  },
  
  // Variants
  elevated: {
    ...SHADOWS.base,
    borderWidth: 0,
  },
  
  outlined: {
    borderWidth: 1,
    borderColor: COLORS.border.primary,
    shadowOpacity: 0,
    elevation: 0,
  },
  
  filled: {
    backgroundColor: COLORS.gray[50],
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  
  // Padding variants
  padding_none: {
    padding: 0,
  },
  
  padding_sm: {
    padding: SPACING.sm,
  },
  
  padding_md: {
    padding: SPACING.md,
  },
  
  padding_lg: {
    padding: SPACING.lg,
  },
  
  padding_xl: {
    padding: SPACING.xl,
  },
});

export default Card;