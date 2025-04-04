// TextInput component for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  TextInput as RNTextInput, 
  View, 
  Text, 
  TouchableOpacity 
} from 'react-native';
import { PRIMARY, NEUTRAL, SEMANTIC } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';

/**
 * Reusable TextInput component with label, error handling, and icons
 * 
 * @param {object} props - Component props
 * @param {string} props.label - Input label text
 * @param {string} props.value - Input value
 * @param {function} props.onChangeText - Function to call when text changes
 * @param {string} props.placeholder - Input placeholder text
 * @param {boolean} props.secureTextEntry - Whether input should hide text (for passwords)
 * @param {boolean} props.multiline - Whether input should allow multiple lines
 * @param {string} props.error - Error message to display
 * @param {React.ReactNode} props.leftIcon - Icon to display at left side of input
 * @param {React.ReactNode} props.rightIcon - Icon to display at right side of input
 * @param {function} props.onRightIconPress - Function to call when right icon is pressed
 * @param {object} props.style - Additional styles for input container
 * @param {object} props.inputStyle - Additional styles for the input itself
 * @param {string} props.keyboardType - Keyboard type for input
 */
const TextInput = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  multiline = false,
  error,
  leftIcon,
  rightIcon,
  onRightIconPress,
  style,
  inputStyle,
  keyboardType,
  onBlur,
  ...rest
}) => {
  // State to toggle password visibility
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  // State to track if input is focused
  const [isFocused, setIsFocused] = useState(false);
  
  // Toggle password visibility
  const togglePasswordVisibility = () => {
    setIsPasswordVisible(!isPasswordVisible);
  };
  
  // Handle focus
  const handleFocus = () => {
    setIsFocused(true);
  };
  
  // Handle blur
  const handleBlur = (e) => {
    setIsFocused(false);
    if (onBlur) {
      onBlur(e);
    }
  };
  
  // Render the password toggle button if this is a secure input
  const renderPasswordToggle = () => {
    if (!secureTextEntry) return null;
    
    return (
      <TouchableOpacity 
        style={styles.rightIcon} 
        onPress={togglePasswordVisibility}
        hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
      >
        <Text style={styles.passwordToggleText}>
          {isPasswordVisible ? 'Hide' : 'Show'}
        </Text>
      </TouchableOpacity>
    );
  };
  
  // Get container style based on state
  const getContainerStyle = () => {
    const containerStyles = [styles.inputContainer];
    
    if (isFocused) {
      containerStyles.push(styles.inputContainerFocused);
    }
    
    if (error) {
      containerStyles.push(styles.inputContainerError);
    }
    
    if (multiline) {
      containerStyles.push(styles.multilineContainer);
    }
    
    return containerStyles;
  };
  
  return (
    <View style={[styles.container, style]}>
      {label && <Text style={styles.label}>{label}</Text>}
      
      <View style={getContainerStyle()}>
        {leftIcon && <View style={styles.leftIcon}>{leftIcon}</View>}
        
        <RNTextInput
          style={[
            styles.input,
            leftIcon && styles.inputWithLeftIcon,
            (rightIcon || secureTextEntry) && styles.inputWithRightIcon,
            multiline && styles.multilineInput,
            inputStyle
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={NEUTRAL.MEDIUM}
          secureTextEntry={secureTextEntry && !isPasswordVisible}
          multiline={multiline}
          onFocus={handleFocus}
          onBlur={handleBlur}
          keyboardType={keyboardType}
          {...rest}
        />
        
        {rightIcon ? (
          <TouchableOpacity 
            style={styles.rightIcon} 
            onPress={onRightIconPress}
            disabled={!onRightIconPress}
          >
            {rightIcon}
          </TouchableOpacity>
        ) : renderPasswordToggle()}
      </View>
      
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
    width: '100%',
  },
  label: {
    ...TEXT_STYLE.LABEL,
    color: NEUTRAL.DARKER,
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHT,
    borderRadius: 8,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  inputContainerFocused: {
    borderColor: PRIMARY.MAIN,
    borderWidth: 2,
  },
  inputContainerError: {
    borderColor: SEMANTIC.ERROR,
  },
  multilineContainer: {
    minHeight: 100,
    alignItems: 'flex-start',
  },
  input: {
    ...TEXT_STYLE.BODY,
    flex: 1,
    color: NEUTRAL.DARKEST,
    paddingVertical: 12,
    paddingHorizontal: 16,
    minHeight: 48,
  },
  inputWithLeftIcon: {
    paddingLeft: 8,
  },
  inputWithRightIcon: {
    paddingRight: 8,
  },
  multilineInput: {
    textAlignVertical: 'top',
    minHeight: 100,
    paddingTop: 12,
  },
  leftIcon: {
    paddingLeft: 16,
  },
  rightIcon: {
    paddingRight: 16,
  },
  errorText: {
    ...TEXT_STYLE.CAPTION,
    color: SEMANTIC.ERROR,
    marginTop: 4,
  },
  passwordToggleText: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
    fontSize: 12,
  }
});

export default TextInput;