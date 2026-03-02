import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import GOOGLE_CONFIG from '../config/googleConfig';
import Logger from '../utils/logger';

class GoogleSignInService {
  constructor() {
    this.isConfigured = false;
    this.configure();
  }

  configure() {
    try {
      Logger.log('Google Sign-In configured successfully');
      Logger.log('Platform:', Platform.OS);
      Logger.log('Web Client ID:', GOOGLE_CONFIG.webClientId);
      
      // Configure native Google Sign-In with platform-specific client IDs
      const config = {
        webClientId: GOOGLE_CONFIG.webClientId, // For ID token (backend verification)
        offlineAccess: true, // To get refresh token
        forceCodeForRefreshToken: true,
        scopes: GOOGLE_CONFIG.scopes || ['email', 'profile'],
      };
      
      // Add iOS client ID if on iOS
      if (Platform.OS === 'ios' && GOOGLE_CONFIG.iosClientId) {
        config.iosClientId = GOOGLE_CONFIG.iosClientId;
        Logger.log('iOS Client ID:', GOOGLE_CONFIG.iosClientId);
      }
      
      // Add Android client ID if on Android (optional but recommended)
      if (Platform.OS === 'android' && GOOGLE_CONFIG.androidClientId) {
        // Note: For Android, the client ID is matched via SHA-1 fingerprint
        // The webClientId is used to get the ID token
        Logger.log('Android Client ID (SHA-1 matched):', GOOGLE_CONFIG.androidClientId);
      }
      
      Logger.log('Configuring GoogleSignin with:', JSON.stringify(config, null, 2));
      
      GoogleSignin.configure(config);
      
      this.isConfigured = true;
    } catch (error) {
      Logger.error('Error configuring Google Sign-In:', error);
      this.isConfigured = false;
    }
  }

  async signIn() {
    try {
      if (!this.isConfigured) {
        Logger.error('Google Sign-In not configured');
        throw new Error('Google Sign-In not configured');
      }

      Logger.auth(' Starting Google Sign-In...');
      
      // Check if Google Play Services are available
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      Logger.auth(' Google Play Services available');
      
      // Sign in — v15 returns a typed response instead of throwing on cancellation
      const response = await GoogleSignin.signIn();
      Logger.auth(' Raw response from GoogleSignin:', JSON.stringify(response, null, 2));

      // v15 API: must check response.type before accessing response.data
      if (response.type !== 'success') {
        Logger.auth(' Google Sign-In not completed, type:', response.type);
        const codeMap = {
          cancelled: 'SIGN_IN_CANCELLED',
          noSavedCredentialFound: 'NO_SAVED_CREDENTIAL',
        };
        return {
          success: false,
          error: response.type === 'cancelled' ? 'Sign-in was cancelled' : 'Sign-in was not completed',
          code: codeMap[response.type] || response.type?.toUpperCase() || 'UNKNOWN',
        };
      }

      Logger.auth(' Google Sign-In successful');
      const userInfo = response.data;

      // Check the structure of the response
      Logger.auth(' Response structure:');
      Logger.log('  - userInfo.user:', userInfo.user ? 'EXISTS' : '❌ MISSING');
      Logger.log('  - userInfo.idToken:', userInfo.idToken ? 'Present' : '❌ MISSING');
      Logger.log('  - userInfo.serverAuthCode:', userInfo.serverAuthCode ? 'Present' : '❌ MISSING');

      // Validate that we have the necessary data
      if (!userInfo.user) {
        Logger.error('🔴 ERROR: userInfo.user is undefined!');
        Logger.error('🔴 Full response object:', JSON.stringify(response, null, 2));
        throw new Error('User information not returned from Google Sign-In');
      }

      if (!userInfo.idToken) {
        Logger.error('🔴 ERROR: No ID Token received!');
        Logger.error('🔴 This usually means iosClientId / webClientId is not configured correctly');
        Logger.error('🔴 Check your Google Cloud Console OAuth client settings');
        throw new Error('No ID Token received. Please check Google Sign-In configuration.');
      }

      // Get tokens
      const tokens = await GoogleSignin.getTokens();
      Logger.auth(' Tokens object:', JSON.stringify(tokens, null, 2));
      Logger.auth(' Access Token:', tokens.accessToken ? 'Present' : '❌ MISSING');
      
      Logger.auth(' User email:', userInfo.user.email);
      Logger.auth(' User name:', userInfo.user.name);
      Logger.auth(' ID Token present:', userInfo.idToken ? 'YES' : 'NO');
      
      return {
        success: true,
        user: {
          id: userInfo.user.id,
          name: userInfo.user.name,
          email: userInfo.user.email,
          photo: userInfo.user.photo,
          familyName: userInfo.user.familyName,
          givenName: userInfo.user.givenName,
        },
        idToken: userInfo.idToken,
        accessToken: tokens.accessToken,
        serverAuthCode: userInfo.serverAuthCode, // For backend token exchange
      };
    } catch (error) {
      Logger.error('🔴 Google Sign-In error:', error);
      Logger.error('🔴 Error details:', JSON.stringify(error, null, 2));
      
      // Handle specific error cases
      let errorMessage = 'Google Sign-In failed';
      let errorCode = 'UNKNOWN';
      
      if (error.code) {
        errorCode = error.code;
        switch (error.code) {
          case 'SIGN_IN_CANCELLED':
            errorMessage = 'Sign-in was cancelled';
            break;
          case 'IN_PROGRESS':
            errorMessage = 'Sign-in is already in progress';
            break;
          case 'PLAY_SERVICES_NOT_AVAILABLE':
            errorMessage = 'Google Play Services not available';
            break;
          case 'SIGN_IN_REQUIRED':
            errorMessage = 'Sign-in is required';
            break;
          case 'DEVELOPER_ERROR':
            errorMessage = 'Configuration error. Check SHA-1 fingerprint and OAuth client setup';
            break;
          default:
            errorMessage = error.message || 'Google Sign-In failed';
        }
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      return {
        success: false,
        error: errorMessage,
        code: errorCode,
        fullError: error,
      };
    }
  }

  async signOut() {
    try {
      await GoogleSignin.signOut();
      Logger.auth(' Google Sign-Out successful');
      return { success: true };
    } catch (error) {
      Logger.error('🔴 Google Sign-Out error:', error);
      return { success: false, error: error.message };
    }
  }

  async revokeAccess() {
    try {
      await GoogleSignin.revokeAccess();
      Logger.auth(' Google access revoked');
      return { success: true };
    } catch (error) {
      Logger.error('🔴 Google revoke access error:', error);
      return { success: false, error: error.message };
    }
  }

  async isSignedIn() {
    try {
      return await GoogleSignin.isSignedIn();
    } catch (error) {
      Logger.error('Error checking sign-in status:', error);
      return false;
    }
  }

  async getCurrentUser() {
    try {
      const userInfo = await GoogleSignin.getCurrentUser();
      return userInfo;
    } catch (error) {
      Logger.error('Error getting current user:', error);
      return null;
    }
  }

  async getTokens() {
    try {
      const tokens = await GoogleSignin.getTokens();
      return tokens;
    } catch (error) {
      Logger.error('Error getting tokens:', error);
      return null;
    }
  }
}

// Export fresh instance to force reload
export default new GoogleSignInService();