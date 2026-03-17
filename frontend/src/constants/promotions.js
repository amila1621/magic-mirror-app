/**
 * Premium promotion banner configurations
 * Each banner has a unique ID and content properties
 */
import { COLORS } from './colors';

export const PREMIUM_BANNERS = {
    // Standard premium promotion
    default: {
        id: 'default',
        title: 'Upgrade to Premium',
        description: 'Get unlimited outfit analyses and personalized style tips',
        backgroundColor: COLORS.deepTeal,
        buttonText: 'Upgrade',
        active: false,
    },
    
    // Welcome message for new users (beta)
    welcome: {
        id: 'welcome',
        title: 'Welcome!',
        description: 'We\'re in beta — try all features free! Love it? Fund us and help us grow ❤️',
        backgroundColor: COLORS.deepTeal,
        buttonText: 'Fund Us on PayPal',
        active: true,
    },
    
    // Summer promotion
    summerSale: {
        id: 'summerSale',
        title: 'Summer Sale: 30% Off Premium',
        description: 'Limited time offer until August 31',
        backgroundColor: '#FF9500',
        buttonText: 'Get Offer',
        active: false,
    },
    
    // New features promotion
    newFeatures: {
        id: 'newFeatures',
        title: 'New Premium Features',
        description: 'Try our advanced color matching technology',
        backgroundColor: '#5856D6',
        buttonText: 'Learn More',
        active: false,
    },
    
    // Holiday promotion
    holidayOffer: {
        id: 'holidayOffer',
        title: 'Holiday Special: 40% Off',
        description: 'Gift yourself premium style insights',
        backgroundColor: '#E91E63',
        buttonText: 'Claim Now',
        active: false,
    }
};

/**
 * Get the currently active banner configuration
 * @returns {Object} The active banner configuration
 */
export const getActiveBanner = () => {
  const activeBanner = Object.values(PREMIUM_BANNERS).find(banner => banner.active);
  return activeBanner || PREMIUM_BANNERS.default;
};

/**
 * Activate a specific banner by ID
 * @param {string} bannerId The ID of the banner to activate
 * @returns {boolean} True if banner was found and activated, false otherwise
 */
export const activateBanner = (bannerId) => {
  // Set all banners to inactive
  Object.keys(PREMIUM_BANNERS).forEach(key => {
    PREMIUM_BANNERS[key].active = false;
  });
  
  // Set selected banner to active
  if (PREMIUM_BANNERS[bannerId]) {
    PREMIUM_BANNERS[bannerId].active = true;
    return true;
  }
  
  // If banner not found, activate default
  PREMIUM_BANNERS.default.active = true;
  return false;
};