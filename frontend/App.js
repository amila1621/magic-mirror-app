import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import IconProvider from './src/utils/IconProvider';
import AuthProvider from './src/utils/AuthProvider';
import NotificationProvider from './src/utils/NotificationProvider';
import { ThemeProvider } from './src/utils/ThemeContext';
import ErrorBoundary from './src/components/ErrorBoundary';
import { RootNavigator } from './src/navigation';
import { FocusProvider } from './src/components/FocusManager';

export default function App() {
  return (
    <ErrorBoundary>
      <FocusProvider>
        <IconProvider>
          <SafeAreaProvider>
            <AuthProvider>
              <ThemeProvider>
                <NotificationProvider>
                  <RootNavigator />
                </NotificationProvider>
              </ThemeProvider>
            </AuthProvider>
          </SafeAreaProvider>
        </IconProvider>
      </FocusProvider>
    </ErrorBoundary>
  );
}