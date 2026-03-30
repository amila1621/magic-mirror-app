import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SCREENS } from '../constants/routes';

// Import auth screens
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import EmailVerificationScreen from '../screens/auth/EmailVerificationScreen';

// Import legal screens for registration flow
import TermsOfServiceScreen from '../screens/profile/TermsOfServiceScreen';
import PrivacyPolicyScreen from '../screens/profile/PrivacyPolicyScreen';

const AuthStack = createNativeStackNavigator();

const AuthStackNavigator = () => {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <AuthStack.Screen name={SCREENS.LOGIN} component={LoginScreen} />
      <AuthStack.Screen name={SCREENS.REGISTER} component={RegisterScreen} />
      <AuthStack.Screen name={SCREENS.FORGOT_PASSWORD} component={ForgotPasswordScreen} />
      <AuthStack.Screen name={SCREENS.RESET_PASSWORD} component={ResetPasswordScreen} />
      <AuthStack.Screen name={SCREENS.TERMS_OF_SERVICE} component={TermsOfServiceScreen} />
      <AuthStack.Screen name={SCREENS.PRIVACY_POLICY} component={PrivacyPolicyScreen} />
      <AuthStack.Screen name={SCREENS.EMAIL_VERIFICATION} component={EmailVerificationScreen} />
    </AuthStack.Navigator>
  );
};

export default AuthStackNavigator;