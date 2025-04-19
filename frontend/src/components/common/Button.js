// Button component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  TouchableOpacity, 
  Text, 
  ActivityIndicator, 
  View 
} from 'react-native';
import { PRIMARY, SECONDARY, NEUTRAL, withOpacity } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';

/**
 * Reusable Button component
 * 
 * @param {object} props - Component props
 * @param {string} props.variant - Button style variant: 'primary', 'secondary', 'outline', 'text'
 * @param {string} props.size - Button size: 'small', 'medium', 'large'
 * @param {boolean} props.fullWidth - Whether button should take full width
 * @param {boolean} props.disabled - Whether button is disabled
 * @param {boolean} props.loading - Whether button is in loading state
 * @param {function} props.onPress - Function to call when button is pressed
 * @param {string} props.text - Button text
 * @param {React.ReactNode} props.leftIcon - Icon to display before text
 * @param {React.ReactNode} props.rightIcon - Icon to display after text
 * @param {object} props.style - Additional styles to apply
 * @param {object} props.textStyle - Additional styles for button text
 */
const Button = ({
  variant = 'primary',
  size = 'medium',
  fullWidth = false,
  disabled = false,
  loading = false,
  onPress,
  text,
  leftIcon,
  rightIcon,
  style,
  textStyle,
  ...rest
}) => {
  // Determine button styles based on variant and state
  const getButtonStyles = () => {
    const baseStyles = [styles.button, styles[`${size}Button`]];
    
    if (fullWidth) {
      baseStyles.push(styles.fullWidth);
    }
    
    if (variant === 'primary') {
      baseStyles.push(styles.primaryButton);
    } else if (variant === 'secondary') {
      baseStyles.push(styles.secondaryButton);
    } else if (variant === 'outline') {
      baseStyles.push(styles.outlineButton);
    } else if (variant === 'text') {
      baseStyles.push(styles.textButton);
    } else if (variant === 'premium') {
      baseStyles.push(styles.premiumButton);
    }
    
    if (disabled) {
      baseStyles.push(styles.disabledButton);
    }
    
    return baseStyles;
  };
  
  // Determine text styles based on variant and state
  const getTextStyles = () => {
    const baseStyles = [styles.buttonText, styles[`${size}Text`]];
    
    if (variant === 'primary') {
      baseStyles.push(styles.primaryText);
    } else if (variant === 'secondary') {
      baseStyles.push(styles.secondaryText);
    } else if (variant === 'outline') {
      baseStyles.push(styles.outlineText);
    } else if (variant === 'text') {
      baseStyles.push(styles.textButtonText);
    } else if (variant === 'premium') {
      baseStyles.push(styles.premiumText);
    }
    
    if (disabled) {
      baseStyles.push(styles.disabledText);
    }
    
    return baseStyles;
  };
  
  // Loading indicator color based on variant
  const getLoaderColor = () => {
    if (variant === 'primary' || variant === 'secondary' || variant === 'premium') {
      return 'white';
    }
    return PRIMARY.MAIN;
  };
  
  // Render the button content
  const renderContent = () => {
    if (loading) {
      return <ActivityIndicator color={getLoaderColor()} size="small" testID="loading-indicator" />;
    }
    
    return (
      <View style={styles.contentContainer}>
        {leftIcon && <View style={styles.iconLeft}>{leftIcon}</View>}
        <Text style={[...getTextStyles(), textStyle]}>{text}</Text>
        {rightIcon && <View style={styles.iconRight}>{rightIcon}</View>}
      </View>
    );
  };
  
  return (
    <TouchableOpacity
      style={[...getButtonStyles(), style]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.7}
      {...rest}
    >
      {renderContent()}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  
  // Size variants
  smallButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    minHeight: 36,
  },
  mediumButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    minHeight: 48,
  },
  largeButton: {
    paddingVertical: 16,
    paddingHorizontal: 32,
    minHeight: 56,
  },
  
  // Style variants
  primaryButton: {
    backgroundColor: PRIMARY.MAIN,  // Using the purple color specified (#AA60C8)
    borderWidth: 0,
    elevation: 2,
    shadowColor: NEUTRAL.DARKEST,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  secondaryButton: {
    backgroundColor: SECONDARY.MAIN,
    borderWidth: 0,
    elevation: 2,
    shadowColor: NEUTRAL.DARKEST,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  outlineButton: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: PRIMARY.MAIN,
  },
  textButton: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 8,
    minHeight: 0,
  },
  premiumButton: {
    backgroundColor: PRIMARY.DARK,
    borderWidth: 0,
    elevation: 3,
    shadowColor: NEUTRAL.DARKEST,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
  },
  
  // State variants
  disabledButton: {
    backgroundColor: NEUTRAL.LIGHT,
    borderColor: NEUTRAL.LIGHT,
    elevation: 0,
    shadowOpacity: 0,
  },
  fullWidth: {
    width: '100%',
  },
  
  // Text styles
  buttonText: {
    ...TEXT_STYLE.BUTTON,
    textAlign: 'center',
  },
  smallText: {
    fontSize: 12,
  },
  mediumText: {
    fontSize: 14,
  },
  largeText: {
    fontSize: 16,
  },
  
  // Text color variants
  primaryText: {
    color: PRIMARY.CONTRAST,
  },
  secondaryText: {
    color: SECONDARY.CONTRAST,
  },
  outlineText: {
    color: PRIMARY.MAIN,
  },
  textButtonText: {
    color: PRIMARY.MAIN,
  },
  premiumText: {
    color: PRIMARY.CONTRAST,
  },
  disabledText: {
    color: NEUTRAL.MEDIUM,
  },
  
  // Content layout
  contentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  },
});

export default Button;