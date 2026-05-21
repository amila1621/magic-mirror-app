import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import notificationService from '../services/notificationService';
import { useAuthStore } from '../store/zustand';

const NotificationProvider = ({ children }) => {
  const { user, isLoggedIn, token } = useAuthStore();

  useEffect(() => {
    let isMounted = true;

    const initializeNotifications = async () => {
      try {
        // Verify token is a valid string
        const isValidToken = typeof token === 'string' && token.length > 0;
        
        // Only initialize if user is logged in and has valid token
        if (isLoggedIn && isValidToken && user?.notifications !== false) {
          console.log('🔔 User is authenticated with notifications enabled, initializing...');
          
          // Check if device supports notifications
          if (!notificationService.isSupported()) {
            console.log('🔔 Push notifications not supported on this device');
            return;
          }

          // Permission request is deferred to PushPermissionModal (shown after first analysis).
          // Here we only set up listeners for users who have already granted permission.
          if (isMounted) {
            await notificationService.setupListenersOnly?.();
          }
        } else {
          const reason = !isLoggedIn ? 'not logged in' : !isValidToken ? 'invalid token' : 'notifications disabled';
          console.log(`🔔 Skipping notification initialization: ${reason}`, {
            isLoggedIn,
            tokenType: typeof token,
            tokenValid: isValidToken,
            notificationsPreference: user?.notifications
          });
        }
      } catch (error) {
        console.error('🔔 Error initializing notifications:', error);
      }
    };

    // Initialize notifications when user state changes
    initializeNotifications();

    // Cleanup function
    return () => {
      isMounted = false;
      // Note: We don't cleanup the service here as user might navigate back
      // Service cleanup is handled when user explicitly disables notifications
    };
  }, [isLoggedIn, token, user?.notifications]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      console.log('🔔 NotificationProvider unmounting, cleaning up...');
      // Only cleanup if user is logging out or app is closing
      // notificationService.cleanup();
    };
  }, []);

  return children;
};

export default NotificationProvider;