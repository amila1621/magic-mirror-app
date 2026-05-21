import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SCREENS } from '../../constants/routes';
import { COLORS } from '../../constants/colors';
import { getActiveBanner } from '../../constants/promotions';

/**
 * Premium promotion banner component that displays the currently active promotion
 * @param {Object} props Component props
 * @param {Object} props.bannerConfig Optional override for banner configuration
 * @param {Function} props.onPress Optional custom press handler
 */
const PremiumBanner = ({ bannerConfig, onPress, style }) => {
  const navigation = useNavigation();
  
  // Use provided banner config or get the active one from promotions
  const banner = bannerConfig || getActiveBanner();
  
  const handlePress = () => {
    if (onPress) {
      onPress(banner);
    } else {
      navigation.navigate(SCREENS.SUBSCRIPTION);
    }
  };
  
  return (
    <TouchableOpacity 
      style={[
        styles.premiumBanner,
        { backgroundColor: banner.backgroundColor || COLORS.deepTeal },
        style,
      ]}
      onPress={handlePress}
    >
      <View style={styles.premiumContent}>
        <Text style={styles.premiumTitle}>{banner.title}</Text>
        <Text style={styles.premiumDescription}>{banner.description}</Text>
      </View>
      <TouchableOpacity 
        style={styles.premiumButton}
        onPress={handlePress}
      >
        <Text style={styles.premiumButtonText}>{banner.buttonText || 'Upgrade'}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  premiumBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 20,
    marginVertical: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  premiumContent: {
    flex: 1,
    marginRight: 16,
  },
  premiumTitle: {
    fontSize: 14,
    fontWeight: '200',
    color: COLORS.white,
    marginBottom: 4,
    letterSpacing: 1,
  },
  premiumDescription: {
    fontSize: 12,
    color: COLORS.white,
    opacity: 0.8,
  },
  premiumButton: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  premiumButtonText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: COLORS.deepTeal,
  },
});

export default PremiumBanner;