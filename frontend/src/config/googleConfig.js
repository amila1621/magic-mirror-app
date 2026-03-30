// Google Sign-in Configuration
// Client IDs loaded from .env via react-native-dotenv (@env)
import {
  GOOGLE_WEB_CLIENT_ID,
  GOOGLE_IOS_CLIENT_ID,
  GOOGLE_ANDROID_CLIENT_ID,
} from '@env';

const GOOGLE_CONFIG = {
  webClientId: GOOGLE_WEB_CLIENT_ID,
  iosClientId: GOOGLE_IOS_CLIENT_ID,
  androidClientId: GOOGLE_ANDROID_CLIENT_ID,
  scopes: ['email', 'profile'],
  hostedDomain: '',
  forceCodeForRefreshToken: true,
  accountName: '',
  profileImageSize: 120,
};

export default GOOGLE_CONFIG;
