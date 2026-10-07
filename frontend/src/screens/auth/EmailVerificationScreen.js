import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { authApi } from '../../api';
import { useAuthStore } from '../../store/zustand';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const EmailVerificationScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [verificationCode, setVerificationCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [canResend, setCanResend] = useState(true);
  const [resendTimer, setResendTimer] = useState(0);
  const [error, setError] = useState('');

  const { email } = route.params || {};
  // Read token/refreshToken/user from store — set there during registration before navigating here
  const token = useAuthStore((state) => state.token);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const user = useAuthStore((state) => state.user);

  useEffect(() => {
    let interval;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer(timer => timer - 1);
      }, 1000);
    } else {
      setCanResend(true);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  const handleVerifyEmail = async () => {
    if (!verificationCode.trim()) {
      setError(t('auth.emailVerification.instructions'));
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      await authApi.verifyEmail(verificationCode.trim());
      // Verification succeeded — log in and enter the app
      useAuthStore.getState().loginSuccess({ user, token, refreshToken });
    } catch (error) {
      setError(error.message || 'Verification failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (!canResend) return;

    setIsResending(true);
    setError('');

    try {
      await authApi.sendEmailVerification();
      Alert.alert(t('common.ok'), t('auth.emailVerification.resendButton'));
      setCanResend(false);
      setResendTimer(60);
    } catch (error) {
      setError(error.message || 'Failed to resend verification code');
    } finally {
      setIsResending(false);
    }
  };

  const handleSkipVerification = () => {
    Alert.alert(
      t('auth.emailVerification.title'),
      'You can verify your email later from the settings. Are you sure you want to continue?',
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.ok'),
          onPress: () => useAuthStore.getState().loginSuccess({ user, token, refreshToken })
        }
      ]
    );
  };

  const isButtonDisabled = isLoading || !verificationCode.trim();
  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';

  return (
    <SafeAreaView style={[{ flex: 1, backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: theme.background }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.scrollContent, { backgroundColor: theme.background }]}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={[E.authTitle, { textAlign: 'center', marginBottom: 12 }]}>
              {t('auth.emailVerification.title')}
            </Text>
            <Text style={[E.bodySmall, { textAlign: 'center', lineHeight: 22 }]}>
              {t('auth.emailVerification.instructions')}{'\n'}
              <Text style={[E.bodySmall, { fontWeight: '700', color: theme.primary }]}>
                {email}
              </Text>
            </Text>
          </View>

          {/* Form */}
          <View style={styles.formContainer}>
            {/* Code input */}
            <View style={E.inputWrap}>
              <Text style={E.inputLabel}>
                {t('auth.emailVerification.title').toUpperCase()}
              </Text>
              <TextInput
                style={[
                  E.input,
                  error && { borderColor: '#FF3B30' },
                  { textAlign: 'center', fontSize: 22, fontWeight: '300', letterSpacing: 6, color: theme.text.primary }
                ]}
                placeholder="000000"
                placeholderTextColor={theme.text.secondary}
                value={verificationCode}
                onChangeText={setVerificationCode}
                keyboardType="number-pad"
                maxLength={6}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleVerifyEmail}
              />
              {error ? (
                <Text style={E.inputErrorText}>{error}</Text>
              ) : null}
            </View>

            {/* Verify button */}
            <TouchableOpacity
              style={[
                E.btnFilled,
                E.btnFullWidth,
                styles.verifyButton,
                isButtonDisabled && {
                  backgroundColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'
                }
              ]}
              onPress={handleVerifyEmail}
              disabled={isButtonDisabled}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.white} size="small" />
              ) : (
                <Text style={E.btnText}>
                  {t('auth.emailVerification.title').toUpperCase()}
                </Text>
              )}
            </TouchableOpacity>

            {/* Resend section */}
            <View style={styles.resendContainer}>
              <Text style={[E.bodySmall, { marginBottom: 8, textAlign: 'center' }]}>
                {t('auth.emailVerification.instructions')}
              </Text>
              <TouchableOpacity
                onPress={handleResendCode}
                disabled={!canResend || isResending}
                style={styles.resendButton}
              >
                <Text style={[
                  E.label,
                  { color: (!canResend || isResending) ? theme.text.secondary : theme.primary, letterSpacing: 2 }
                ]}>
                  {isResending
                    ? t('common.loading').toUpperCase()
                    : canResend
                      ? t('auth.emailVerification.resendButton').toUpperCase()
                      : `${t('auth.emailVerification.resendButton').toUpperCase()} ${resendTimer}S`}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Skip link */}
            <TouchableOpacity
              onPress={handleSkipVerification}
              style={styles.skipButton}
            >
              <Text style={[E.caption, { textDecorationLine: 'underline', letterSpacing: 1 }]}>
                {t('auth.emailVerification.backToLogin').toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  formContainer: {
    flex: 1,
  },
  verifyButton: {
    height: 50,
    marginTop: 24,
    marginBottom: 32,
  },
  resendContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  resendButton: {
    padding: 8,
  },
  skipButton: {
    alignItems: 'center',
    padding: 16,
  },
});

export default EmailVerificationScreen;
