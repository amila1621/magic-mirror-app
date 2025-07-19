import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import GOOGLE_CONFIG from '../config/googleConfig';

class GoogleSignInService {
  constructor() {
    this.isConfigured = false;
    this.configure();
  }

  configure() {
    try {
      GoogleSignin.configure({
        webClientId: GOOGLE_CONFIG.webClientId,
        iosClientId: Platform.OS === 'ios' ? GOOGLE_CONFIG.iosClientId : undefined,
        scopes: GOOGLE_CONFIG.scopes,
        hostedDomain: GOOGLE_CONFIG.hostedDomain,
        forceCodeForRefreshToken: GOOGLE_CONFIG.forceCodeForRefreshToken,
        accountName: GOOGLE_CONFIG.accountName,
        profileImageSize: GOOGLE_CONFIG.profileImageSize,
        offlineAccess: true, // This ensures we get an ID token
      });
      this.isConfigured = true;
      console.log('Google Sign-In configured successfully');
    } catch (error) {
      console.error('Error configuring Google Sign-In:', error);
      this.isConfigured = false;
    }
  }

  async signIn() {
    try {
      if (!this.isConfigured) {
        console.error('Google Sign-In not configured');
        throw new Error('Google Sign-In not configured');
      }

      console.log('Starting Google Sign-In...');
      
      // Check if device supports Google Play Services (Android)
      try {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        console.log('Google Play Services available');
      } catch (playServicesError) {
        console.error('Google Play Services error:', playServicesError);
        throw playServicesError;
      }

      // Get user info
      const userInfo = await GoogleSignin.signIn();
      
      console.log('🔵 Google Sign-In successful:', userInfo);
      
      // Extract data from the response structure
      const data = userInfo.data || userInfo;
      
      console.log('🔵 ID Token:', data.idToken ? 'Present' : 'Missing');
      console.log('🔵 Access Token:', data.accessToken ? 'Present' : 'Missing');
      console.log('🔵 User:', data.user ? 'Present' : 'Missing');
      
      return {
        success: true,
        user: data.user,
        idToken: data.idToken,
        accessToken: data.accessToken,
      };
    } catch (error) {
      console.error('Google Sign-In error:', error);
      console.error('Error code:', error.code);
      console.error('Error message:', error.message);
      
      // Handle specific error codes
      let errorMessage = 'Google Sign-In failed';
      
      if (error.code === 'SIGN_IN_CANCELLED') {
        errorMessage = 'Sign-in was cancelled';
      } else if (error.code === 'IN_PROGRESS') {
        errorMessage = 'Sign-in is already in progress';
      } else if (error.code === 'PLAY_SERVICES_NOT_AVAILABLE') {
        errorMessage = 'Google Play Services not available. Please install Google Play Services.';
      } else if (error.code === 'SIGN_IN_REQUIRED') {
        errorMessage = 'Sign-in required';
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      return {
        success: false,
        error: errorMessage,
        code: error.code,
        fullError: error,
      };
    }
  }

  async signOut() {
    try {
      await GoogleSignin.signOut();
      console.log('Google Sign-Out successful');
      return { success: true };
    } catch (error) {
      console.error('Google Sign-Out error:', error);
      return { success: false, error: error.message };
    }
  }

  async revokeAccess() {
    try {
      await GoogleSignin.revokeAccess();
      console.log('Google access revoked');
      return { success: true };
    } catch (error) {
      console.error('Google revoke access error:', error);
      return { success: false, error: error.message };
    }
  }

  async isSignedIn() {
    try {
      const isSignedIn = await GoogleSignin.isSignedIn();
      return isSignedIn;
    } catch (error) {
      console.error('Error checking Google sign-in status:', error);
      return false;
    }
  }

  async getCurrentUser() {
    try {
      const currentUser = await GoogleSignin.getCurrentUser();
      return currentUser;
    } catch (error) {
      console.error('Error getting current Google user:', error);
      return null;
    }
  }

  async getTokens() {
    try {
      const tokens = await GoogleSignin.getTokens();
      return tokens;
    } catch (error) {
      console.error('Error getting Google tokens:', error);
      return null;
    }
  }
}

// Export singleton instance
export default new GoogleSignInService();