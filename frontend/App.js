import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StripeProvider } from '@stripe/stripe-react-native';
import IconProvider from './src/utils/IconProvider';
import AuthProvider from './src/utils/AuthProvider';
import NotificationProvider from './src/utils/NotificationProvider';
import { ThemeProvider } from './src/utils/ThemeContext';
import ErrorBoundary from './src/components/ErrorBoundary';
import { RootNavigator } from './src/navigation';
import { FocusProvider } from './src/components/FocusManager';
import subscriptionApi from './src/api/subscriptionApi';
import useAuthStore from './src/store/zustand/authStore';

export default function App() {
  const [stripeKey, setStripeKey] = React.useState('');
  const isLoggedIn = useAuthStore(state => state.isLoggedIn);

  React.useEffect(() => {
    subscriptionApi
      .getConfig()
      .then(({ publishable_key }) => setStripeKey(publishable_key || ''))
      .catch(() => {}); // fail silently — now a public endpoint, no auth needed
  }, [isLoggedIn]);

  return (
    <ErrorBoundary>
      <FocusProvider>
        <IconProvider>
          <SafeAreaProvider>
            <AuthProvider>
              <ThemeProvider>
                <NotificationProvider>
                  <StripeProvider
                    publishableKey={stripeKey}
                    merchantIdentifier="merchant.com.fashioninsight"
                  >
                    <RootNavigator />
                  </StripeProvider>
                </NotificationProvider>
              </ThemeProvider>
            </AuthProvider>
          </SafeAreaProvider>
        </IconProvider>
      </FocusProvider>
    </ErrorBoundary>
  );
}