// Loading component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  View, 
  ActivityIndicator, 
  Text, 
  Modal 
} from 'react-native';
import { PRIMARY, NEUTRAL, withOpacity } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';

/**
 * Loading component for displaying loading states
 * Can be used as an inline loading indicator or a modal overlay
 * 
 * @param {object} props - Component props
 * @param {boolean} props.visible - Whether the loading indicator is visible
 * @param {string} props.text - Text to display with the loading indicator
 * @param {string} props.size - Size of the loading indicator: 'small', 'large'
 * @param {string} props.color - Color of the loading indicator
 * @param {boolean} props.overlay - Whether to show as a modal overlay
 * @param {boolean} props.transparent - Whether the overlay background is transparent
 * @param {object} props.style - Additional styles
 */
const Loading = ({
  visible = true,
  text,
  size = 'large',
  color = PRIMARY.MAIN,
  overlay = false,
  transparent = false,
  style,
}) => {
  // Basic loading content
  const loadingContent = (
    <View style={[styles.container, style]}>
      <ActivityIndicator size={size} color={color} />
      {text && <Text style={styles.text}>{text}</Text>}
    </View>
  );
  
  // If not visible, return null
  if (!visible) {
    return null;
  }
  
  // If overlay mode, render in a modal
  if (overlay) {
    return (
      <Modal
        transparent
        animationType="fade"
        visible={visible}
      >
        <View style={[
          styles.modalBackground,
          transparent && styles.transparentBackground
        ]}>
          <View style={styles.modalContent}>
            <ActivityIndicator size={size} color={color} />
            {text && <Text style={styles.text}>{text}</Text>}
          </View>
        </View>
      </Modal>
    );
  }
  
  // Otherwise, return the inline loading indicator
  return loadingContent;
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  text: {
    ...TEXT_STYLE.BODY,
    marginLeft: 12,
    color: NEUTRAL.DARKER,
  },
  modalBackground: {
    flex: 1,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.5),
    alignItems: 'center',
    justifyContent: 'center',
  },
  transparentBackground: {
    backgroundColor: 'transparent',
  },
  modalContent: {
    backgroundColor: NEUTRAL.LIGHTEST,
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'column',
    minWidth: 150,
    minHeight: 100,
    elevation: 5,
    shadowColor: NEUTRAL.DARKEST,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
  },
});

export default Loading;