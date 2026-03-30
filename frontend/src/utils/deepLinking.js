import * as Linking from 'expo-linking';
import { NavigationContainer } from '@react-navigation/native';
import { SCREENS } from '../constants/routes';

// Define URL scheme and prefixes
const PREFIX = Linking.createURL('/');
const UNIVERSAL_LINK_PREFIX = 'https://fashioninsight.app';

// Deep link configuration
export const linkingConfig = {
  prefixes: [PREFIX, UNIVERSAL_LINK_PREFIX],
  config: {
    screens: {
      // Auth screens
      Auth: {
        screens: {
          [SCREENS.LOGIN]: 'login',
          [SCREENS.REGISTER]: 'register',
          [SCREENS.FORGOT_PASSWORD]: 'forgot-password',
          [SCREENS.RESET_PASSWORD]: {
            path: 'reset-password',
            parse: {
              token: (token) => token,
            },
          },
          [SCREENS.EMAIL_VERIFICATION]: {
            path: 'verify-email/:token?',
            parse: {
              token: (token) => token,
            },
          },
        },
      },
      
      // Main app screens
      Main: {
        screens: {
          // Tab navigation
          HomeTab: {
            screens: {
              [SCREENS.HOME]: 'home',
            },
          },
          CameraTab: {
            screens: {
              [SCREENS.CAMERA]: 'camera',
              [SCREENS.PHOTO_PREVIEW]: 'photo-preview',
            },
          },
          InsightsTab: {
            screens: {
              [SCREENS.INSIGHTS]: 'insights',
            },
          },
          ProfileTab: {
            screens: {
              [SCREENS.PROFILE]: 'profile',
            },
          },
          
          // Standalone screens
          [SCREENS.OUTFIT_DETAILS]: {
            path: 'outfit/:outfitId',
            parse: {
              outfitId: (outfitId) => outfitId,
            },
          },
          [SCREENS.STYLE_INSPIRATION]: {
            path: 'style/:styleId?',
            parse: {
              styleId: (styleId) => styleId,
            },
          },
          [SCREENS.COLOR_TRENDS]: {
            path: 'colors/:colorId?',
            parse: {
              colorId: (colorId) => colorId,
            },
          },
          [SCREENS.LOOKBOOK]: 'lookbook',
          [SCREENS.HISTORY]: 'history',
          [SCREENS.CHANGE_PASSWORD]: 'settings/password',
          [SCREENS.PRIVACY_POLICY]: 'privacy',
          [SCREENS.TERMS_OF_SERVICE]: 'terms',
          [SCREENS.SUBSCRIPTION]: 'subscription',
        },
      },
      
      // Shared links
      Share: {
        path: 'share/:type/:id',
        parse: {
          type: (type) => type,
          id: (id) => id,
        },
      },
      
      // Universal links for sharing
      SharedOutfit: {
        path: 'shared/outfit/:outfitId/:token?',
        parse: {
          outfitId: (outfitId) => outfitId,
          token: (token) => token,
        },
      },
      
      // OAuth callback
      OAuthCallback: {
        path: 'auth/callback/:provider',
        parse: {
          provider: (provider) => provider,
        },
      },
    },
  },
};

// Deep link utilities class
export class DeepLinkManager {
  static instance = null;
  
  constructor() {
    if (DeepLinkManager.instance) {
      return DeepLinkManager.instance;
    }
    
    this.navigationRef = null;
    this.isReady = false;
    this.pendingUrl = null;
    this.listeners = [];
    
    DeepLinkManager.instance = this;
  }
  
  // Initialize deep linking
  initialize(navigationRef) {
    this.navigationRef = navigationRef;
    
    // Handle initial URL (app was closed and opened via link)
    this.handleInitialUrl();
    
    // Listen for incoming URLs (app is running)
    this.addLinkingListener();
  }
  
  // Set navigation ready state
  setReady(ready) {
    this.isReady = ready;
    
    // Process pending URL if navigation is ready
    if (this.isReady && this.pendingUrl) {
      this.handleDeepLink(this.pendingUrl);
      this.pendingUrl = null;
    }
  }
  
  // Handle initial URL when app starts
  async handleInitialUrl() {
    try {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        if (this.isReady) {
          this.handleDeepLink(initialUrl);
        } else {
          this.pendingUrl = initialUrl;
        }
      }
    } catch (error) {
      console.error('Error getting initial URL:', error?.message || 'unknown error');
    }
  }
  
  // Add linking event listener
  addLinkingListener() {
    const subscription = Linking.addEventListener('url', (event) => {
      if (this.isReady) {
        this.handleDeepLink(event.url);
      } else {
        this.pendingUrl = event.url;
      }
    });
    
    this.listeners.push(subscription);
  }
  
  // Handle deep link navigation
  handleDeepLink(url) {
    if (!this.navigationRef || !this.isReady) {
      this.pendingUrl = url;
      return;
    }
    
    try {
      const parsedUrl = Linking.parse(url);
      
      // Handle special cases
      if (this.handleSpecialCases(parsedUrl)) {
        return;
      }
      
      // Use React Navigation's built-in linking
      // The linking config will handle the navigation automatically
      
    } catch (error) {
      console.error('Error handling deep link:', error?.message || 'unknown error');
      this.handleFallback(url);
    }
  }
  
  // Handle special deep link cases
  handleSpecialCases(parsedUrl) {
    const { hostname, path, queryParams } = parsedUrl;
    
    // Handle email verification
    if (path?.includes('verify-email')) {
      const token = queryParams?.token || path.split('/').pop();
      if (token) {
        this.navigateToEmailVerification(token);
        return true;
      }
    }
    
    // Handle OAuth callback
    if (path?.includes('auth/callback')) {
      const provider = path.split('/').pop();
      if (provider) {
        this.handleOAuthCallback(provider, queryParams);
        return true;
      }
    }
    
    // Handle shared content
    if (path?.includes('shared/')) {
      this.handleSharedContent(parsedUrl);
      return true;
    }
    
    // Handle password reset — covers both fashioninsight:///reset-password (path)
    // and fashioninsight://reset-password (hostname, older format)
    if (path?.includes('reset-password') || hostname === 'reset-password') {
      const token = queryParams?.token;
      if (token && typeof token === 'string' && token.trim().length > 10) {
        this.navigateToPasswordReset(token.trim());
        return true;
      }
    }
    
    return false;
  }
  
  // Navigate to email verification
  navigateToEmailVerification(token) {
    if (this.navigationRef) {
      this.navigationRef.navigate(SCREENS.EMAIL_VERIFICATION, { token });
    }
  }
  
  // Handle OAuth callback
  handleOAuthCallback(provider, queryParams) {
    
    // Extract OAuth data
    const { code, state, error } = queryParams || {};
    
    if (error) {
      console.error(`OAuth error for ${provider}:`, error);
      // Navigate to login with error
      if (this.navigationRef) {
        this.navigationRef.navigate(SCREENS.LOGIN, { 
          oauthError: error 
        });
      }
      return;
    }
    
    if (code) {
      // Handle successful OAuth
      if (this.navigationRef) {
        this.navigationRef.navigate(SCREENS.LOGIN, {
          oauthProvider: provider,
          oauthCode: code,
          oauthState: state
        });
      }
    }
  }
  
  // Handle shared content
  handleSharedContent(parsedUrl) {
    const { path, queryParams } = parsedUrl;
    const pathParts = path.split('/');
    
    if (pathParts.includes('outfit')) {
      const outfitIndex = pathParts.indexOf('outfit');
      const outfitId = pathParts[outfitIndex + 1];
      const token = pathParts[outfitIndex + 2] || queryParams?.token;
      
      if (outfitId) {
        this.navigateToSharedOutfit(outfitId, token);
      }
    }
  }
  
  // Navigate to shared outfit
  navigateToSharedOutfit(outfitId, token) {
    if (this.navigationRef) {
      this.navigationRef.navigate(SCREENS.OUTFIT_DETAILS, {
        outfitId,
        shareToken: token,
        isShared: true
      });
    }
  }
  
  // Navigate to password reset
  navigateToPasswordReset(token) {
    if (this.navigationRef) {
      this.navigationRef.navigate(SCREENS.RESET_PASSWORD, { token });
    }
  }
  
  // Handle fallback for unrecognized links
  handleFallback(url) {
    if (this.navigationRef) {
      this.navigationRef.navigate(SCREENS.HOME);
    }
  }
  
  // Generate deep links
  static generateLink(screen, params = {}) {
    const links = {
      [SCREENS.HOME]: '/home',
      [SCREENS.OUTFIT_DETAILS]: `/outfit/${params.outfitId}`,
      [SCREENS.STYLE_INSPIRATION]: `/style/${params.styleId || ''}`,
      [SCREENS.COLOR_TRENDS]: `/colors/${params.colorId || ''}`,
      [SCREENS.LOOKBOOK]: '/lookbook',
      [SCREENS.PROFILE]: '/profile',
      [SCREENS.EMAIL_VERIFICATION]: `/verify-email/${params.token || ''}`,
      'SHARED_OUTFIT': `/shared/outfit/${params.outfitId}${params.token ? `/${params.token}` : ''}`,
    };
    
    const path = links[screen];
    if (!path) {
      console.warn(`No deep link defined for screen: ${screen}`);
      return null;
    }
    
    return Linking.createURL(path);
  }
  
  // Generate universal link
  static generateUniversalLink(screen, params = {}) {
    const path = DeepLinkManager.generateLink(screen, params);
    if (!path) return null;
    
    return path.replace(PREFIX, UNIVERSAL_LINK_PREFIX);
  }
  
  // Share outfit with deep link
  static async shareOutfit(outfitId, shareToken) {
    try {
      const link = DeepLinkManager.generateUniversalLink('SHARED_OUTFIT', {
        outfitId,
        token: shareToken
      });
      
      if (link) {
        await Linking.openURL(`mailto:?subject=Check out this outfit&body=Take a look at this outfit: ${link}`);
      }
    } catch (error) {
      console.error('Error sharing outfit:', error);
    }
  }
  
  // Open external URL
  static async openExternalUrl(url) {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        console.warn('Cannot open URL:', url);
      }
    } catch (error) {
      console.error('Error opening external URL:', error);
    }
  }
  
  // Clean up listeners
  cleanup() {
    this.listeners.forEach(subscription => {
      subscription?.remove();
    });
    this.listeners = [];
  }
}

// Create singleton instance
export const deepLinkManager = new DeepLinkManager();

// Hook for using deep linking in components
export const useDeepLinking = () => {
  const generateLink = (screen, params) => DeepLinkManager.generateLink(screen, params);
  const generateUniversalLink = (screen, params) => DeepLinkManager.generateUniversalLink(screen, params);
  const shareOutfit = (outfitId, shareToken) => DeepLinkManager.shareOutfit(outfitId, shareToken);
  const openExternalUrl = (url) => DeepLinkManager.openExternalUrl(url);
  
  return {
    generateLink,
    generateUniversalLink,
    shareOutfit,
    openExternalUrl
  };
};

// Default export
export default {
  linkingConfig,
  DeepLinkManager,
  deepLinkManager,
  useDeepLinking
};