/**
 * Premium promotion banner configurations
 * Each banner has a unique ID and content properties
 * Strings are resolved via i18n at call time (not import time).
 */
import { COLORS } from './colors';
import i18n from '../i18n';

// Internal activation state (not translated)
const _bannerActive = {
  default: false,
  welcome: false,
  summerSale: false,
  newFeatures: false,
  holidayOffer: false,
};

/**
 * Return the full banner config for a given key, with i18n strings evaluated at call time.
 */
const _makeBanner = (key, backgroundColor, active) => ({
  id: key,
  get title() { return i18n.t(`promotions.${key}.title`); },
  get description() { return i18n.t(`promotions.${key}.description`); },
  get buttonText() { return i18n.t(`promotions.${key}.buttonText`); },
  backgroundColor,
  active,
});

export const PREMIUM_BANNERS = {
    get default()     { return _makeBanner('default',     COLORS.deepTeal, _bannerActive.default); },
    get welcome()     { return _makeBanner('welcome',     COLORS.deepTeal, _bannerActive.welcome); },
    get summerSale()  { return _makeBanner('summerSale',  '#FF9500',       _bannerActive.summerSale); },
    get newFeatures() { return _makeBanner('newFeatures', '#5856D6',       _bannerActive.newFeatures); },
    get holidayOffer(){ return _makeBanner('holidayOffer','#E91E63',       _bannerActive.holidayOffer); },
};

/**
 * Get the currently active banner configuration
 * @returns {Object} The active banner configuration
 */
export const getActiveBanner = () => {
  const activeKey = Object.keys(_bannerActive).find(key => _bannerActive[key]);
  return activeKey ? PREMIUM_BANNERS[activeKey] : PREMIUM_BANNERS.default;
};

/**
 * Activate a specific banner by ID
 * @param {string} bannerId The ID of the banner to activate
 * @returns {boolean} True if banner was found and activated, false otherwise
 */
export const activateBanner = (bannerId) => {
  // Set all banners to inactive
  Object.keys(_bannerActive).forEach(key => {
    _bannerActive[key] = false;
  });

  // Set selected banner to active
  if (_bannerActive.hasOwnProperty(bannerId)) {
    _bannerActive[bannerId] = true;
    return true;
  }

  // If banner not found, activate default
  _bannerActive.default = true;
  return false;
};