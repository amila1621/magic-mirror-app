// AdBanner component for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  Image 
} from 'react-native';
import { NEUTRAL, PRIMARY, SECONDARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import Button from './Button';

/**
 * Ad Banner component for displaying advertisements to free tier users
 * Also includes upgrade prompts for premium subscription
 * 
 * @param {object} props - Component props
 * @param {string} props.type - Type of ad: 'standard', 'premium-promo'
 * @param {string} props.imageUrl - URL for the ad image
 * @param {string} props.title - Ad title
 * @param {string} props.description - Ad description
 * @param {string} props.ctaText - Call to action button text
 * @param {function} props.onPress - Function to call when CTA is pressed
 * @param {function} props.onClose - Function to call when close button is pressed
 * @param {boolean} props.closeable - Whether the ad can be closed
 * @param {object} props.style - Additional styles
 */
const AdBanner = ({
  type = 'standard',
  imageUrl,
  title,
  description,
  ctaText = 'Learn More',
  onPress,
  onClose,
  closeable = false,
  style,
}) => {
  const [closed, setClosed] = useState(false);
  
  // If ad is closed, return null
  if (closed) {
    return null;
  }
  
  // Handle close button press
  const handleClose = () => {
    setClosed(true);
    if (onClose) {
      onClose();
    }
  };
  
  // Handle premium promotion style
  const isPremiumPromo = type === 'premium-promo';
  
  return (
    <View style={[
      styles.container, 
      isPremiumPromo ? styles.premiumContainer : null,
      style
    ]}>
      {/* Close button */}
      {closeable && (
        <TouchableOpacity 
          style={styles.closeButton} 
          onPress={handleClose}
          hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
        >
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>
      )}
      
      {/* Ad content layout */}
      <View style={styles.contentContainer}>
        {/* Ad image */}
        {imageUrl && (
          <Image 
            source={{ uri: imageUrl }} 
            style={styles.image}
            resizeMode="cover"
          />
        )}
        
        {/* Ad text content */}
        <View style={styles.textContainer}>
          {title && (
            <Text style={[
              styles.title,
              isPremiumPromo ? styles.premiumTitle : null
            ]}>
              {title}
            </Text>
          )}
          
          {description && (
            <Text style={[
              styles.description,
              isPremiumPromo ? styles.premiumDescription : null
            ]}>
              {description}
            </Text>
          )}
        </View>
      </View>
      
      {/* Call to action button */}
      <Button
        text={ctaText}
        variant={isPremiumPromo ? 'premium' : 'secondary'}
        size="small"
        onPress={onPress}
        style={styles.ctaButton}
      />
      
      {/* "Ad" indicator for standard ads */}
      {!isPremiumPromo && (
        <View style={styles.adIndicator}>
          <Text style={styles.adIndicatorText}>Ad</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    backgroundColor: NEUTRAL.LIGHTER,
    padding: 16,
    marginVertical: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  premiumContainer: {
    backgroundColor: PRIMARY.LIGHT,
    borderWidth: 1,
    borderColor: PRIMARY.MAIN,
  },
  closeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 1,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: withOpacity(NEUTRAL.DARKEST, 0.1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    ...TEXT_STYLE.BODY_BOLD,
    fontSize: 12,
    color: NEUTRAL.DARKER,
  },
  contentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  image: {
    width: 80,
    height: 80,
    borderRadius: 8,
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    ...TEXT_STYLE.SUBTITLE,
    marginBottom: 4,
    color: NEUTRAL.DARKEST,
  },
  premiumTitle: {
    color: PRIMARY.DARK,
  },
  description: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  premiumDescription: {
    color: NEUTRAL.DARKEST,
  },
  ctaButton: {
    alignSelf: 'flex-start',
  },
  adIndicator: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: withOpacity(NEUTRAL.DARKER, 0.7),
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  adIndicatorText: {
    ...TEXT_STYLE.CAPTION,
    fontSize: 10,
    color: NEUTRAL.LIGHTEST,
  },
});

export default AdBanner;