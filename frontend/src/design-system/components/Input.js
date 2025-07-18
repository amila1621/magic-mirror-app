import React, { useState } from 'react';
import { View, TextInput, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS } from '../tokens';
import { ACCESSIBILITY_ROLES } from '../../utils/accessibility';

const Input = ({
  label,
  placeholder,
  value,
  onChangeText,
  error,
  helperText,
  leftIcon,
  rightIcon,
  secureTextEntry = false,
  editable = true,
  multiline = false,
  numberOfLines = 1,
  keyboardType = 'default',
  returnKeyType = 'done',
  autoCapitalize = 'sentences',
  autoCorrect = true,
  style,
  inputStyle,
  containerStyle,
  onFocus,
  onBlur,
  testID,
  ...props
}) => {
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = (e) => {
    setIsFocused(true);
    onFocus && onFocus(e);
  };

  const handleBlur = (e) => {
    setIsFocused(false);
    onBlur && onBlur(e);
  };

  const inputContainerStyles = [
    styles.inputContainer,
    isFocused && styles.inputContainerFocused,
    error && styles.inputContainerError,
    !editable && styles.inputContainerDisabled,
    containerStyle,
  ];

  const inputStyles = [
    styles.input,
    multiline && styles.inputMultiline,
    inputStyle,
  ];

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text style={[
          styles.label,
          error && styles.labelError,
          !editable && styles.labelDisabled,
        ]}>
          {label}
        </Text>
      )}
      
      <View style={inputContainerStyles}>
        {leftIcon && (
          <View style={styles.iconContainer}>
            {leftIcon}
          </View>
        )}
        
        <TextInput
          style={inputStyles}
          placeholder={placeholder}
          placeholderTextColor={COLORS.text.tertiary}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
          editable={editable}
          multiline={multiline}
          numberOfLines={numberOfLines}
          keyboardType={keyboardType}
          returnKeyType={returnKeyType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          onFocus={handleFocus}
          onBlur={handleBlur}
          testID={testID}
          accessibilityRole={ACCESSIBILITY_ROLES.TEXT}
          accessibilityState={{
            disabled: !editable
          }}
          {...props}
        />
        
        {rightIcon && (
          <TouchableOpacity 
            style={styles.iconContainer}
            activeOpacity={0.7}
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
          >
            {rightIcon}
          </TouchableOpacity>
        )}
      </View>
      
      {(error || helperText) && (
        <Text 
          style={[
            styles.helperText,
            error && styles.errorText,
          ]}
          accessibilityRole={error ? ACCESSIBILITY_ROLES.ALERT : ACCESSIBILITY_ROLES.TEXT}
          accessibilityLiveRegion={error ? 'polite' : 'none'}
        >
          {error || helperText}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: SPACING.xs,
  },
  
  label: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.text.primary,
    marginBottom: SPACING.xs,
    fontFamily: TYPOGRAPHY.fontFamily.primary,
  },
  
  labelError: {
    color: COLORS.error,
  },
  
  labelDisabled: {
    color: COLORS.text.disabled,
  },
  
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border.primary,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    minHeight: 44,
    ...SHADOWS.sm,
  },
  
  inputContainerFocused: {
    borderColor: COLORS.border.focus,
    ...SHADOWS.base,
  },
  
  inputContainerError: {
    borderColor: COLORS.border.error,
  },
  
  inputContainerDisabled: {
    backgroundColor: COLORS.gray[100],
    borderColor: COLORS.border.secondary,
    shadowOpacity: 0,
    elevation: 0,
  },
  
  input: {
    flex: 1,
    fontSize: TYPOGRAPHY.fontSize.base,
    fontFamily: TYPOGRAPHY.fontFamily.primary,
    color: COLORS.text.primary,
    paddingVertical: SPACING.sm,
    includeFontPadding: false,
  },
  
  inputMultiline: {
    minHeight: 80,
    textAlignVertical: 'top',
    paddingTop: SPACING.sm,
  },
  
  iconContainer: {
    padding: SPACING.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  helperText: {
    fontSize: TYPOGRAPHY.fontSize.sm,
    color: COLORS.text.secondary,
    marginTop: SPACING.xs,
    fontFamily: TYPOGRAPHY.fontFamily.primary,
  },
  
  errorText: {
    color: COLORS.error,
  },
});

export default Input;