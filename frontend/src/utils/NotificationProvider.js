import React, { useEffect, useRef } from 'react';
import notificationService from '../services/notificationService';
import { userApi } from '../api';
import { useAuthStore } from '../store/zustand';

const NotificationProvider = ({ children }) => {
  const { user, isLoggedIn, token, updateUser } = useAuthStore();
  const isValidToken = typeof token === 'string' && token.length > 0;
  const pushEnabled = user?.push_notifications_enabled;
  // Re-register the device at most once per login session (tokens refresh every 30 min)
  const registeredThisSession = useRef(false);

  useEffect(() => {
    let isMounted = true;

    const initializeNotifications = async () => {
      try {
        if (!isLoggedIn || !isValidToken) {
          registeredThisSession.current = false;
          console.log('🔔 Skipping notification initialization: not logged in');
          return;
        }

        if (!notificationService.isSupported()) {
          console.log('🔔 Push notifications not supported on this device');
          return;
        }

        // Sessions saved before the preference was part of the user object: fetch it once
        if (pushEnabled === undefined) {
          const profile = await userApi.getProfile();
          const data = profile?.data || profile;
          if (isMounted && data && typeof data.push_notifications_enabled === 'boolean') {
            updateUser({ push_notifications_enabled: data.push_notifications_enabled });
          }
          return; // effect re-runs once the preference is in the store
        }

        if (pushEnabled && !registeredThisSession.current) {
          // Logout removes this device's token; put it back for users who opted in.
          // Never prompts — first-time opt-in stays with PushPermissionModal / Profile toggle.
          registeredThisSession.current = true;
          await notificationService.restoreRegistration();
        } else if (isMounted) {
          notificationService.setupListenersOnly();
        }
      } catch (error) {
        console.error('🔔 Error initializing notifications:', error);
      }
    };

    initializeNotifications();

    return () => {
      isMounted = false;
    };
  }, [isLoggedIn, isValidToken, pushEnabled]);

  return children;
};

export default NotificationProvider;
