import React from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { useTheme } from '../../utils/ThemeContext';

const ValidatedInput = ({
  label,
  value,
  onChangeText,
  onBlur,
  error,
  placeholder,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'none',
  multiline = false,
  numberOfLines = 1,
  maxLength,
  editable = true,
  style,
  inputStyle,
  labelStyle,
  errorStyle,
  ...props
}) => {
  const { theme, isDarkMode } = useTheme();

  const borderColor = error
    ? '#FF3B30'
    : isDarkMode
      ? 'rgba(255,255,255,0.20)'
      : 'rgba(0,0,0,0.15)';

  const disabledBg = isDarkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text style={[
          styles.label,
          { color: theme.text.secondary },
          labelStyle,
        ]}>
          {typeof label === 'string' ? label.toUpperCase() : label}
        </Text>
      )}

      <TextInput
        style={[
          styles.input,
          {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor,
            backgroundColor: editable ? theme.surface : disabledBg,
            color: editable ? theme.text.primary : theme.text.secondary,
          },
          inputStyle,
        ]}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={theme.text.secondary}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        numberOfLines={numberOfLines}
        maxLength={maxLength}
        editable={editable}
        {...props}
      />

      {error && (
        <Text style={[styles.errorText, errorStyle]}>
          {error}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 6,
  },
  input: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 14,
    minHeight: 48,
    borderRadius: 8,
  },
  errorText: {
    fontSize: 12,
    color: '#FF3B30',
    marginTop: 4,
  },
});

export default ValidatedInput;
