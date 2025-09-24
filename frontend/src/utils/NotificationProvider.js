import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import notificationService from '../services/notificationService';
import { useAuthStore } from '../store/zustand';

const NotificationProvider = ({ children }) => {
  const { user, isAuthenticated } = useAuthStore();

  useEffect(() => {
    let isMounted = true;

    const initializeNotifications = async () => {
      try {
        // Only initialize if user is authenticated and notifications are enabled
        if (isAuthenticated && user?.notifications) {
          console.log('🔔 User is authenticated with notifications enabled, initializing...');
          
          // Check if device supports notifications
          if (!notificationService.isSupported()) {
            console.log('🔔 Push notifications not supported on this device');
            return;
          }

          // Initialize notification service
          if (isMounted) {
            await notificationService.initialize();
          }
        } else if (isAuthenticated && user?.notifications === false) {
          console.log('🔔 User has notifications disabled');
        } else {
          console.log('🔔 User not authenticated, skipping notification initialization');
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
  }, [isAuthenticated, user?.notifications]);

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