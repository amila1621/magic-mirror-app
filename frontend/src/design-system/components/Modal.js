import React from 'react';
import {
  View,
  Text,
  Modal as RNModal,
  StyleSheet,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Dimensions,
} from 'react-native';
import { COLORS, TYPOGRAPHY, SPACING, RADIUS, SHADOWS, Z_INDEX } from '../tokens';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

const Modal = ({
  visible,
  onClose,
  title,
  children,
  size = 'md',
  position = 'center',
  animationType = 'fade',
  transparent = true,
  dismissOnBackdropPress = true,
  showCloseButton = true,
  style,
  contentStyle,
  overlayStyle,
  ...props
}) => {
  const handleBackdropPress = () => {
    if (dismissOnBackdropPress && onClose) {
      onClose();
    }
  };

  const modalStyles = [
    styles.modal,
    styles[position],
    overlayStyle,
  ];

  const contentStyles = [
    styles.content,
    styles[`size_${size}`],
    contentStyle,
    style,
  ];

  return (
    <RNModal
      visible={visible}
      animationType={animationType}
      transparent={transparent}
      onRequestClose={onClose}
      statusBarTranslucent={true}
      {...props}
    >
      <TouchableWithoutFeedback onPress={handleBackdropPress}>
        <View style={modalStyles}>
          <TouchableWithoutFeedback>
            <View style={contentStyles}>
              {(title || showCloseButton) && (
                <View style={styles.header}>
                  {title && (
                    <Text style={styles.title}>{title}</Text>
                  )}
                  {showCloseButton && (
                    <TouchableOpacity
                      style={styles.closeButton}
                      onPress={onClose}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.closeButtonText}>×</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
              
              <View style={styles.body}>
                {children}
              </View>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </RNModal>
  );
};

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    backgroundColor: COLORS.overlay,
  },
  
  // Position variants
  center: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  
  bottom: {
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  
  top: {
    justifyContent: 'flex-start',
    alignItems: 'center',
    paddingTop: SPACING['2xl'],
  },
  
  // Content container
  content: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    ...SHADOWS.xl,
    maxHeight: screenHeight * 0.9,
  },
  
  // Size variants
  size_sm: {
    width: Math.min(screenWidth * 0.8, 300),
    maxWidth: 300,
  },
  
  size_md: {
    width: Math.min(screenWidth * 0.9, 400),
    maxWidth: 400,
  },
  
  size_lg: {
    width: Math.min(screenWidth * 0.95, 600),
    maxWidth: 600,
  },
  
  size_full: {
    width: screenWidth,
    height: screenHeight,
    borderRadius: 0,
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border.primary,
  },
  
  title: {
    fontSize: TYPOGRAPHY.fontSize.lg,
    fontWeight: TYPOGRAPHY.fontWeight.semibold,
    color: COLORS.text.primary,
    fontFamily: TYPOGRAPHY.fontFamily.primary,
    flex: 1,
  },
  
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: RADIUS.full,
    backgroundColor: COLORS.gray[100],
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: SPACING.md,
  },
  
  closeButtonText: {
    fontSize: 24,
    color: COLORS.text.secondary,
    fontWeight: TYPOGRAPHY.fontWeight.normal,
    lineHeight: 24,
  },
  
  // Body
  body: {
    padding: SPACING.lg,
  },
});

export default Modal;