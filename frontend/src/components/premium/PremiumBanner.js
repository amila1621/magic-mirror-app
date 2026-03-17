import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SCREENS } from '../../constants/routes';
import { COLORS } from '../../constants/colors';
import { getActiveBanner } from '../../constants/promotions';
import { PAYPAL_ME_URL } from '@env';
import { BETA_MODE } from '../../constants/betaConfig';

/**
 * Premium promotion banner component that displays the currently active promotion
 * @param {Object} props Component props
 * @param {Object} props.bannerConfig Optional override for banner configuration
 * @param {Function} props.onPress Optional custom press handler
 */
const PremiumBanner = ({ bannerConfig, onPress }) => {
  const navigation = useNavigation();
  
  // Use provided banner config or get the active one from promotions
  const banner = bannerConfig || getActiveBanner();
  
  const handlePress = () => {
    if (onPress) {
      onPress(banner);
    } else if (BETA_MODE) {
      Linking.openURL(PAYPAL_ME_URL || 'https://paypal.me');
    } else {
      navigation.navigate(SCREENS.SUBSCRIPTION);
    }
  };
  
  return (
    <TouchableOpacity 
      style={[
        styles.premiumBanner, 
        { backgroundColor: banner.backgroundColor || COLORS.deepTeal }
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
    borderRadius: 12,
    padding: 16,
    elevation: 2,
  },
  premiumContent: {
    flex: 1,
    marginRight: 16,
  },
  premiumTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
    marginBottom: 4,
  },
  premiumDescription: {
    fontSize: 14,
    color: COLORS.white,
    opacity: 0.8,
  },
  premiumButton: {
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  premiumButtonText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: COLORS.deepTeal,
  },
});

export default PremiumBanner;