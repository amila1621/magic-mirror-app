import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SCREENS } from '../../constants/routes';
import { authApi } from '../../api';
import { BackIcon } from '../../utils/MaterialIcons';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const ForgotPasswordScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [touched, setTouched] = useState({ email: false });
  const [isLoading, setIsLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const isValidEmail = (email) => {
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    return emailRegex.test(email.trim());
  };

  const validateEmail = (email) => {
    if (!email.trim()) return t('validation.emailRequired');
    if (email.length > 254) return t('validation.emailTooLong');
    if (!isValidEmail(email)) return t('validation.emailInvalid');
    return '';
  };

  const handleEmailChange = (text) => {
    const cleanedEmail = text.trim().toLowerCase();
    setEmail(cleanedEmail);
    if (touched.email) {
      setEmailError(validateEmail(cleanedEmail));
    }
  };

  const handleEmailBlur = () => {
    setTouched(prev => ({ ...prev, email: true }));
    setEmailError(validateEmail(email));
  };

  const handleSendResetEmail = async () => {
    setTouched({ email: true });

    const emailValidationError = validateEmail(email);
    setEmailError(emailValidationError);

    if (emailValidationError) {
      Alert.alert(t('common.error'), t('validation.emailInvalid'));
      return;
    }

    const sanitizedEmail = email.trim().toLowerCase();

    if (!sanitizedEmail) {
      Alert.alert(t('common.error'), t('validation.emailRequired'));
      return;
    }

    setIsLoading(true);

    try {
      const response = await authApi.forgotPassword(sanitizedEmail);

      setEmailSent(true);
      Alert.alert(
        t('auth.forgotPassword.title'),
        'If an account with this email exists, you will receive password reset instructions shortly.',
        [
          {
            text: t('common.ok'),
            onPress: () => navigation.navigate(SCREENS.LOGIN)
          }
        ]
      );
    } catch (error) {
      let errorMessage = 'Failed to send reset email. Please try again.';

      if (error.responseData && error.responseData.message) {
        errorMessage = error.responseData.message;
      }

      Alert.alert(t('common.error'), errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleBackToLogin = () => {
    navigation.navigate(SCREENS.LOGIN);
  };

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';

  if (emailSent) {
    return (
      <View style={[E.container, { backgroundColor: theme.background }]}>
        <View style={[E.center, { paddingHorizontal: 24 }]}>
          {/* Square success icon — editorial aesthetic */}
          <View style={[styles.successIcon, { backgroundColor: theme.primary }]}>
            <Text style={[E.btnText, { color: theme.white, fontSize: 24 }]}>✓</Text>
          </View>
          <Text style={[E.authTitle, { textAlign: 'center', marginBottom: 12 }]}>
            {t('auth.forgotPassword.title')}
          </Text>
          <Text style={[E.bodySmall, { textAlign: 'center', marginBottom: 40, lineHeight: 22 }]}>
            {t('auth.forgotPassword.instructions')}
          </Text>
          <TouchableOpacity
            style={[E.btnFilled, E.btnFullWidth, styles.actionButton]}
            onPress={handleBackToLogin}
          >
            <Text style={E.btnText}>{t('auth.forgotPassword.backToLogin').toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[E.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={10}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Square header bar */}
        <View style={[styles.header, { backgroundColor: theme.primary }]}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={theme.white} />
          </TouchableOpacity>
          <Text style={[E.headerTitle, { color: theme.white }]}>
            {t('auth.resetPassword.title').toUpperCase()}
          </Text>
          <View style={styles.backButtonPlaceholder} />
        </View>

        <View style={styles.formContainer}>
          <View style={styles.titleContainer}>
            <Text style={[E.authTitle, { textAlign: 'center', marginBottom: 12 }]}>
              {t('auth.forgotPassword.title')}
            </Text>
            <Text style={[E.bodySmall, { textAlign: 'center', lineHeight: 22, paddingHorizontal: 20 }]}>
              {t('auth.forgotPassword.instructions')}
            </Text>
          </View>

          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.emailLabel').toUpperCase()}</Text>
            <TextInput
              style={[
                E.input,
                emailError && touched.email && { borderColor: '#FF3B30' }
              ]}
              placeholder={t('auth.emailPlaceholder')}
              placeholderTextColor={theme.text.secondary}
              value={email}
              onChangeText={handleEmailChange}
              onBlur={handleEmailBlur}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              editable={!isLoading}
            />
            {emailError && touched.email && (
              <Text style={E.inputErrorText}>{emailError}</Text>
            )}
          </View>

          <TouchableOpacity
            style={[
              E.btnFilled,
              E.btnFullWidth,
              styles.actionButton,
              (isLoading || !email || !!emailError) && {
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'
              }
            ]}
            onPress={handleSendResetEmail}
            disabled={isLoading || !email || !!emailError}
          >
            {isLoading ? (
              <ActivityIndicator color={theme.white} size="small" />
            ) : (
              <Text style={E.btnText}>{t('auth.forgotPassword.sendButton').toUpperCase()}</Text>
            )}
          </TouchableOpacity>

          <View style={E.authSwitch}>
            <Text style={E.authSwitchTxt}>{t('auth.forgotPassword.backToLogin')} </Text>
            <TouchableOpacity
              onPress={handleBackToLogin}
              disabled={isLoading}
            >
              <Text style={E.authSwitchLink}>{t('auth.loginButton')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    paddingTop: 60,
    paddingBottom: 30,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // No borderRadius — square editorial header
  },
  backButton: {
    padding: 8,
    // No borderRadius
  },
  backButtonPlaceholder: {
    width: 40,
  },
  formContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 40,
  },
  titleContainer: {
    marginBottom: 40,
    alignItems: 'center',
  },
  actionButton: {
    height: 50,
    marginBottom: 24,
  },
  successIcon: {
    width: 64,
    height: 64,
    // Deliberately square — no borderRadius
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
});

export default ForgotPasswordScreen;
