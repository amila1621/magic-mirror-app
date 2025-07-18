import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Accessibility utilities for the Fashion Insight App
 */

// Screen reader detection
export const isScreenReaderEnabled = async () => {
  try {
    return await AccessibilityInfo.isScreenReaderEnabled();
  } catch (error) {
    console.warn('Error checking screen reader status:', error);
    return false;
  }
};

// Reduce motion detection
export const isReduceMotionEnabled = async () => {
  try {
    return await AccessibilityInfo.isReduceMotionEnabled();
  } catch (error) {
    console.warn('Error checking reduce motion status:', error);
    return false;
  }
};

// Announce to screen reader
export const announceForAccessibility = (message) => {
  if (Platform.OS === 'android') {
    AccessibilityInfo.announceForAccessibility(message);
  } else {
    // iOS equivalent
    AccessibilityInfo.announceForAccessibility(message);
  }
};

// Common accessibility labels
export const ACCESSIBILITY_LABELS = {
  // Navigation
  HOME_TAB: 'Home tab',
  CAMERA_TAB: 'Camera tab',
  INSIGHTS_TAB: 'Insights tab',
  PROFILE_TAB: 'Profile tab',
  BACK_BUTTON: 'Go back',
  CLOSE_BUTTON: 'Close',
  MENU_BUTTON: 'Menu',
  
  // Actions
  TAKE_PHOTO: 'Take photo',
  UPLOAD_PHOTO: 'Upload photo from gallery',
  SAVE_OUTFIT: 'Save outfit',
  DELETE_OUTFIT: 'Delete outfit',
  SHARE_OUTFIT: 'Share outfit',
  FAVORITE_OUTFIT: 'Add to favorites',
  UNFAVORITE_OUTFIT: 'Remove from favorites',
  
  // Forms
  EMAIL_INPUT: 'Email address',
  PASSWORD_INPUT: 'Password',
  CONFIRM_PASSWORD_INPUT: 'Confirm password',
  LOGIN_BUTTON: 'Log in',
  REGISTER_BUTTON: 'Create account',
  FORGOT_PASSWORD_BUTTON: 'Forgot password',
  
  // Content
  OUTFIT_IMAGE: 'Outfit image',
  PROFILE_PICTURE: 'Profile picture',
  LOADING: 'Loading',
  ERROR_MESSAGE: 'Error message',
  SUCCESS_MESSAGE: 'Success message',
  
  // AI Analysis
  AI_ANALYSIS: 'AI fashion analysis',
  COLOR_ANALYSIS: 'Color analysis',
  STYLE_SUGGESTIONS: 'Style suggestions',
  TREND_INSIGHTS: 'Trend insights',
};

// Common accessibility hints
export const ACCESSIBILITY_HINTS = {
  // Navigation
  TAB_HINT: 'Tap to switch to this tab',
  BACK_HINT: 'Tap to go back to previous screen',
  CLOSE_HINT: 'Tap to close this screen',
  
  // Actions
  TAKE_PHOTO_HINT: 'Tap to take a photo of your outfit',
  UPLOAD_PHOTO_HINT: 'Tap to select a photo from your gallery',
  SAVE_OUTFIT_HINT: 'Tap to save this outfit to your collection',
  DELETE_OUTFIT_HINT: 'Tap to delete this outfit',
  SHARE_OUTFIT_HINT: 'Tap to share this outfit',
  FAVORITE_HINT: 'Tap to add this outfit to your favorites',
  
  // Forms
  EMAIL_HINT: 'Enter your email address',
  PASSWORD_HINT: 'Enter your password',
  LOGIN_HINT: 'Tap to log in to your account',
  REGISTER_HINT: 'Tap to create a new account',
  
  // Content
  OUTFIT_IMAGE_HINT: 'Double tap to view outfit details',
  PROFILE_PICTURE_HINT: 'Tap to change profile picture',
  
  // Lists
  OUTFIT_LIST_HINT: 'Swipe up and down to browse outfits',
  INSIGHT_LIST_HINT: 'Swipe up and down to browse insights',
};

// Common accessibility roles
export const ACCESSIBILITY_ROLES = {
  BUTTON: 'button',
  LINK: 'link',
  TEXT: 'text',
  HEADER: 'header',
  IMAGE: 'image',
  LIST: 'list',
  LIST_ITEM: 'listitem',
  TAB: 'tab',
  TAB_LIST: 'tablist',
  SEARCH: 'search',
  FORM: 'form',
  ALERT: 'alert',
  DIALOG: 'dialog',
  MENU: 'menu',
  MENU_ITEM: 'menuitem',
  SWITCH: 'switch',
  CHECKBOX: 'checkbox',
  RADIO: 'radio',
  SLIDER: 'slider',
  PROGRESS: 'progressbar',
  STATUS: 'status',
};

// Accessibility state helpers
export const getAccessibilityState = (isSelected, isDisabled, isExpanded) => {
  const state = {};
  
  if (isSelected !== undefined) {
    state.selected = isSelected;
  }
  
  if (isDisabled !== undefined) {
    state.disabled = isDisabled;
  }
  
  if (isExpanded !== undefined) {
    state.expanded = isExpanded;
  }
  
  return state;
};

// Focus management
export const focusElement = (ref) => {
  if (ref && ref.current) {
    if (ref.current.focus) {
      ref.current.focus();
    } else if (ref.current.setNativeProps) {
      ref.current.setNativeProps({
        accessibilityElementsHidden: false,
        importantForAccessibility: 'yes',
      });
    }
  }
};

// Semantic content helpers
export const formatAccessibilityLabel = (label, value, unit) => {
  if (value !== undefined) {
    return `${label}, ${value}${unit || ''}`;
  }
  return label;
};

export const formatTimeAccessibility = (timestamp) => {
  const date = new Date(timestamp);
  const now = new Date();
  const diffInHours = Math.floor((now - date) / (1000 * 60 * 60));
  
  if (diffInHours < 1) {
    return 'Less than an hour ago';
  } else if (diffInHours < 24) {
    return `${diffInHours} hours ago`;
  } else {
    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays} days ago`;
  }
};

// Dynamic content announcement
export const announceStateChange = (oldState, newState, context) => {
  if (oldState !== newState) {
    switch (context) {
      case 'favorite':
        announceForAccessibility(
          newState ? 'Added to favorites' : 'Removed from favorites'
        );
        break;
      case 'save':
        announceForAccessibility(
          newState ? 'Outfit saved' : 'Outfit removed'
        );
        break;
      case 'loading':
        announceForAccessibility(
          newState ? 'Loading' : 'Loading complete'
        );
        break;
      case 'error':
        if (newState) {
          announceForAccessibility('Error occurred');
        }
        break;
      default:
        if (newState) {
          announceForAccessibility(`${context} updated`);
        }
    }
  }
};

// Text scaling helpers
export const getScaledFont = (fontSize, fontScale = 1) => {
  const scaledSize = fontSize * fontScale;
  // Ensure text doesn't become too small or too large
  return Math.max(12, Math.min(scaledSize, 32));
};

// Color contrast helpers
export const meetsContrastRequirement = (foreground, background, level = 'AA') => {
  // This is a simplified version - in production, use a proper color contrast library
  const getLuminance = (color) => {
    // Convert hex to RGB and calculate luminance
    const rgb = color.match(/\w\w/g).map(x => parseInt(x, 16) / 255);
    const [r, g, b] = rgb.map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  
  const l1 = getLuminance(foreground);
  const l2 = getLuminance(background);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  
  return level === 'AAA' ? ratio >= 7 : ratio >= 4.5;
};

// Accessibility testing helpers
export const logAccessibilityInfo = (componentName, props) => {
  if (__DEV__) {
    console.log(`[A11Y] ${componentName}:`, {
      accessibilityLabel: props.accessibilityLabel,
      accessibilityHint: props.accessibilityHint,
      accessibilityRole: props.accessibilityRole,
      accessibilityState: props.accessibilityState,
      accessible: props.accessible,
    });
  }
};

export default {
  isScreenReaderEnabled,
  isReduceMotionEnabled,
  announceForAccessibility,
  ACCESSIBILITY_LABELS,
  ACCESSIBILITY_HINTS,
  ACCESSIBILITY_ROLES,
  getAccessibilityState,
  focusElement,
  formatAccessibilityLabel,
  formatTimeAccessibility,
  announceStateChange,
  getScaledFont,
  meetsContrastRequirement,
  logAccessibilityInfo,
};