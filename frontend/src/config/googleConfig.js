// Google Sign-in Configuration
// Note: You'll need to replace these with your actual Google credentials

const GOOGLE_CONFIG = {
  // Web client ID from Google Cloud Console
  // This is required for both iOS and Android
  webClientId: '409596592529-qsho3b4thhckvjkcirdge428gtb00307.apps.googleusercontent.com',
  
  // iOS client ID (will use webClientId if not specified)
  iosClientId: '409596592529-qsho3b4thhckvjkcirdge428gtb00307.apps.googleusercontent.com',
  
  // Android client ID 
  androidClientId: '409596592529-03g39tl4asbdg8439k4r9vf5d4efaftp.apps.googleusercontent.com',
  
  // Scopes to request
  scopes: ['email', 'profile'],
  
  // Additional configuration
  hostedDomain: '', // Optional: restrict to specific domain
  forceCodeForRefreshToken: true, // Android only
  accountName: '', // Android only
  profileImageSize: 120, // iOS only
};

export default GOOGLE_CONFIG;