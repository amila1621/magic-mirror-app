import './src/i18n'; // must be first — initializes i18next
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { COLORS } from './src/constants/colors';
import { StripeProvider } from '@stripe/stripe-react-native';
import IconProvider from './src/utils/IconProvider';
import AuthProvider from './src/utils/AuthProvider';
import NotificationProvider from './src/utils/NotificationProvider';
import { ThemeProvider } from './src/utils/ThemeContext';
import ErrorBoundary from './src/components/ErrorBoundary';
import { RootNavigator } from './src/navigation';
import { FocusProvider } from './src/components/FocusManager';
import { I18nextProvider } from 'react-i18next';
import i18n from './src/i18n';
import SinhalaFontLoader from './src/i18n/SinhalaFontLoader';
import subscriptionApi from './src/api/subscriptionApi';
import useAuthStore from './src/store/zustand/authStore';

export default function App() {
  const [stripeKey, setStripeKey] = React.useState('');
  const isLoggedIn = useAuthStore(state => state.isLoggedIn);

  React.useEffect(() => {
    subscriptionApi
      .getConfig()
      .then(({ publishable_key }) => setStripeKey(publishable_key || ''))
      .catch(() => {}); // fail silently — public endpoint, no auth needed
  }, []);

  return (
    <ErrorBoundary>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <I18nextProvider i18n={i18n}>
        <SinhalaFontLoader>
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
        </SinhalaFontLoader>
      </I18nextProvider>
    </ErrorBoundary>
  );
}