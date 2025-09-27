import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { userApi } from '../api';
import { useAuthStore } from '../store/zustand';

// Configure how notifications are handled when the app is in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

class NotificationService {
  constructor() {
    this.expoPushToken = null;
    this.notificationListener = null;
    this.responseListener = null;
  }

  // Initialize notification service
  async initialize() {
    try {
      console.log('🔔 Initializing notification service...');
      
      // Check if user has notifications enabled in settings
      const { user, isAuthenticated } = useAuthStore.getState();
      
      // Skip if user not authenticated
      if (!isAuthenticated) {
        console.log('🔔 User not authenticated, skipping notification initialization');
        return null;
      }
      
      if (!user?.notifications) {
        console.log('🔔 Push notifications disabled in user settings');
        return null;
      }

      // Get push token
      const token = await this.registerForPushNotificationsAsync();
      
      if (token) {
        this.expoPushToken = token;
        console.log('🔔 Push token obtained:', token);
        
        // Send token to backend
        await this.updatePushTokenOnServer(token);
        
        // Set up notification listeners
        this.setupNotificationListeners();
        
        return token;
      } else {
        console.log('🔔 No push token obtained - notifications will not work');
        console.log('🔔 This is normal if Firebase is not configured or in development mode');
        return null;
      }
    } catch (error) {
      console.error('🔔 Error initializing notifications:', error);
      return null;
    }
  }

  // Check if Firebase is properly configured
  async checkFirebaseConfiguration() {
    try {
      // Check if google-services.json exists (for Android)
      if (Platform.OS === 'android') {
        // We can't directly check file existence, but we can try a safe Firebase operation
        // If Firebase isn't configured, this will help us determine that
        return true; // Assume it's configured for now, will be caught in token request
      }
      return true;
    } catch (error) {
      return false;
    }
  }

  // Register for push notifications and get token
  async registerForPushNotificationsAsync() {
    let token;

    // For development mode, skip Firebase entirely
    if (__DEV__) {
      console.log('🔔 Development mode: Skipping Firebase push notifications');
      console.log('🔔 Using local notifications only');
      
      // Set up notification channel for Android
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        });
      }
      
      return null; // Don't try to get push tokens in development
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
      });
    }

    if (Device.isDevice) {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      
      if (finalStatus !== 'granted') {
        console.log('🔔 Failed to get push token for push notification!');
        return null;
      }
      
      try {
        const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
        
        if (!projectId) {
          console.log('🔔 No project ID found, skipping push notifications');
          return null;
        } else {
          token = (await Notifications.getExpoPushTokenAsync({
            projectId,
          })).data;
        }
        
        console.log('🔔 Push token generated:', token);
      } catch (e) {
        console.warn('🔔 Push notifications not available:', e.message);
        
        // Check if it's a Firebase configuration error
        if (e.message && e.message.includes('FirebaseApp is not initialized')) {
          console.log('🔔 Firebase not configured. Push notifications disabled.');
          console.log('🔔 To enable: Add google-services.json to android/app/ directory');
          console.log('🔔 Guide: https://docs.expo.dev/push-notifications/fcm-credentials/');
        }
        
        return null;
      }
    } else {
      console.log('🔔 Must use physical device for Push Notifications');
      return null;
    }

    return token;
  }

  // Update push token on server
  async updatePushTokenOnServer(token) {
    try {
      console.log('🔔 Updating push token on server...');
      await userApi.updateProfile({ 
        push_token: token,
        push_notifications_enabled: true 
      });
      console.log('🔔 Push token updated on server successfully');
    } catch (error) {
      console.error('🔔 Error updating push token on server:', error);
    }
  }

  // Remove push token from server (when user disables notifications)
  async removePushTokenFromServer() {
    try {
      console.log('🔔 Removing push token from server...');
      await userApi.updateProfile({ 
        push_token: null,
        push_notifications_enabled: false 
      });
      console.log('🔔 Push token removed from server successfully');
    } catch (error) {
      console.error('🔔 Error removing push token from server:', error);
    }
  }

  // Set up notification listeners
  setupNotificationListeners() {
    // This listener is fired whenever a notification is received while the app is foregrounded
    this.notificationListener = Notifications.addNotificationReceivedListener(notification => {
      console.log('🔔 Notification received in foreground:', notification);
      this.handleForegroundNotification(notification);
    });

    // This listener is fired whenever a user taps on or interacts with a notification
    this.responseListener = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('🔔 Notification response received:', response);
      this.handleNotificationResponse(response);
    });

    console.log('🔔 Notification listeners set up');
  }

  // Handle notification received in foreground
  handleForegroundNotification(notification) {
    const { title, body, data } = notification.request.content;
    
    console.log('🔔 Foreground notification:', { title, body, data });
    
    // You can customize foreground notification behavior here
    // For example, show a custom in-app notification
  }

  // Handle notification tap/interaction
  handleNotificationResponse(response) {
    const { notification } = response;
    const { data } = notification.request.content;
    
    console.log('🔔 User interacted with notification:', data);
    
    // Handle navigation based on notification data
    this.handleNotificationNavigation(data);
  }

  // Handle navigation based on notification data
  handleNotificationNavigation(data) {
    if (!data) return;
    
    // You can use React Navigation here to navigate to specific screens
    // Example navigation logic:
    switch (data.type) {
      case 'outfit_analysis_complete':
        // Navigate to outfit details
        console.log('🔔 Navigate to outfit:', data.outfitId);
        break;
      case 'style_trend':
        // Navigate to style trends
        console.log('🔔 Navigate to style trends');
        break;
      case 'promotion':
        // Navigate to promotions/subscription
        console.log('🔔 Navigate to promotions');
        break;
      default:
        console.log('🔔 Default notification handling');
    }
  }

  // Enable notifications (assumes user is already authenticated)
  async enableNotifications() {
    try {
      console.log('🔔 Enabling notifications...');
      
      // Check if device supports notifications
      if (!this.isSupported()) {
        console.log('🔔 Push notifications not supported on this device');
        return false;
      }

      // Get push token
      const token = await this.registerForPushNotificationsAsync();
      
      if (token) {
        this.expoPushToken = token;
        console.log('🔔 Push token obtained:', token);
        
        // Send token to backend
        await this.updatePushTokenOnServer(token);
        
        // Set up notification listeners
        this.setupNotificationListeners();
        
        console.log('🔔 Notifications enabled successfully');
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('🔔 Error enabling notifications:', error);
      return false;
    }
  }

  // Disable notifications
  async disableNotifications() {
    try {
      console.log('🔔 Disabling notifications...');
      
      // Remove token from server
      await this.removePushTokenFromServer();
      
      // Update user preference
      await userApi.updateProfile({ notifications: false });
      
      // Clean up local state
      this.expoPushToken = null;
      
      console.log('🔔 Notifications disabled successfully');
      return true;
    } catch (error) {
      console.error('🔔 Error disabling notifications:', error);
      return false;
    }
  }


  // Get notification permissions status
  async getPermissionsStatus() {
    try {
      const { status } = await Notifications.getPermissionsAsync();
      return status;
    } catch (error) {
      console.error('🔔 Error getting permissions status:', error);
      return 'undetermined';
    }
  }

  // Check if notifications are supported
  isSupported() {
    return Device.isDevice;
  }

  // Get current push token
  getPushToken() {
    return this.expoPushToken;
  }

  // Cleanup listeners
  cleanup() {
    if (this.notificationListener) {
      Notifications.removeNotificationSubscription(this.notificationListener);
      this.notificationListener = null;
    }
    
    if (this.responseListener) {
      Notifications.removeNotificationSubscription(this.responseListener);
      this.responseListener = null;
    }
    
    console.log('🔔 Notification service cleaned up');
  }
}

// Create singleton instance
const notificationService = new NotificationService();

export default notificationService;

// Export utility functions
export const {
  initialize,
  enableNotifications,
  disableNotifications,
  getPermissionsStatus,
  isSupported,
  getPushToken,
  cleanup
} = notificationService;