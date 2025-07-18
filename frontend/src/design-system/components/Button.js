import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS } from '../tokens';
import { ACCESSIBILITY_ROLES } from '../../utils/accessibility';

const Button = ({
  title,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  onPress,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  accessibilityLabel,
  testID,
  ...props
}) => {
  const buttonStyles = [
    styles.base,
    styles[variant],
    styles[size],
    disabled && styles.disabled,
    style,
  ];

  const textStyles = [
    styles.text,
    styles[`text_${variant}`],
    styles[`text_${size}`],
    disabled && styles.textDisabled,
    textStyle,
  ];

  const handlePress = () => {
    if (!disabled && !loading && onPress) {
      onPress();
    }
  };

  return (
    <TouchableOpacity
      style={buttonStyles}
      onPress={handlePress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      accessibilityLabel={accessibilityLabel || title}
      accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
      accessibilityState={{ 
        disabled: disabled || loading,
        busy: loading 
      }}
      testID={testID}
      {...props}
    >
      {loading && (
        <ActivityIndicator
          size="small"
          color={getSpinnerColor(variant)}
          style={styles.spinner}
        />
      )}
      
      {leftIcon && !loading && (
        <React.Fragment>
          {leftIcon}
        </React.Fragment>
      )}
      
      <Text style={textStyles}>{title}</Text>
      
      {rightIcon && !loading && (
        <React.Fragment>
          {rightIcon}
        </React.Fragment>
      )}
    </TouchableOpacity>
  );
};

const getSpinnerColor = (variant) => {
  switch (variant) {
    case 'primary':
    case 'secondary':
      return COLORS.white;
    case 'outline':
    case 'ghost':
      return COLORS.primary;
    case 'destructive':
      return COLORS.white;
    default:
      return COLORS.white;
  }
};

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: 'transparent',
    ...SHADOWS.sm,
  },
  
  // Variants
  primary: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  
  secondary: {
    backgroundColor: COLORS.secondary,
    borderColor: COLORS.secondary,
  },
  
  outline: {
    backgroundColor: 'transparent',
    borderColor: COLORS.primary,
    shadowOpacity: 0,
    elevation: 0,
  },
  
  ghost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  
  destructive: {
    backgroundColor: COLORS.error,
    borderColor: COLORS.error,
  },
  
  success: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  
  // Sizes
  sm: {
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    minHeight: 36,
  },
  
  md: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    minHeight: 44,
  },
  
  lg: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
    minHeight: 52,
  },
  
  // Disabled state
  disabled: {
    backgroundColor: COLORS.gray[200],
    borderColor: COLORS.gray[200],
    shadowOpacity: 0,
    elevation: 0,
  },
  
  // Text styles
  text: {
    fontFamily: TYPOGRAPHY.fontFamily.primary,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    textAlign: 'center',
    includeFontPadding: false,
  },
  
  // Text variants
  text_primary: {
    color: COLORS.white,
  },
  
  text_secondary: {
    color: COLORS.white,
  },
  
  text_outline: {
    color: COLORS.primary,
  },
  
  text_ghost: {
    color: COLORS.primary,
  },
  
  text_destructive: {
    color: COLORS.white,
  },
  
  text_success: {
    color: COLORS.white,
  },
  
  // Text sizes
  text_sm: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    lineHeight: TYPOGRAPHY.fontSize.sm * TYPOGRAPHY.lineHeight.snug,
  },
  
  text_md: {
    fontSize: TYPOGRAPHY.fontSize.base,
    lineHeight: TYPOGRAPHY.fontSize.base * TYPOGRAPHY.lineHeight.snug,
  },
  
  text_lg: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    lineHeight: TYPOGRAPHY.fontSize.lg * TYPOGRAPHY.lineHeight.snug,
  },
  
  textDisabled: {
    color: COLORS.text.disabled,
  },
  
  spinner: {
    marginRight: SPACING.sm,
  },
});

export default Button;