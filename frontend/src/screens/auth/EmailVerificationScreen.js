import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { authApi } from '../../api';
import { useAuthStore } from '../../store/zustand';
import { Input, Button } from '../../design-system';

const EmailVerificationScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const [verificationCode, setVerificationCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [canResend, setCanResend] = useState(true);
  const [resendTimer, setResendTimer] = useState(0);
  const [error, setError] = useState('');

  const { email } = route.params || {};
  // Read token and user from store — set there during registration before navigating here
  const token = useAuthStore((state) => state.token);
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
      useAuthStore.getState().loginSuccess({ user, token });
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
          onPress: () => useAuthStore.getState().loginSuccess({ user, token })
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.title}>{t('auth.emailVerification.title')}</Text>
            <Text style={styles.subtitle}>
              {t('auth.emailVerification.instructions')}{'\n'}
              <Text style={styles.email}>{email}</Text>
            </Text>
          </View>

          <View style={styles.formContainer}>
            <Input
              label={t('auth.emailVerification.title')}
              placeholder="Enter 6-digit code"
              value={verificationCode}
              onChangeText={setVerificationCode}
              error={error}
              keyboardType="number-pad"
              maxLength={6}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleVerifyEmail}
            />

            <Button
              title={isLoading ? t('common.loading') : t('auth.emailVerification.title')}
              onPress={handleVerifyEmail}
              disabled={isLoading || !verificationCode.trim()}
              loading={isLoading}
              style={styles.verifyButton}
            />

            <View style={styles.resendContainer}>
              <Text style={styles.resendText}>
                {t('auth.emailVerification.instructions')}
              </Text>
              <TouchableOpacity
                onPress={handleResendCode}
                disabled={!canResend || isResending}
                style={styles.resendButton}
              >
                <Text style={[
                  styles.resendButtonText,
                  (!canResend || isResending) && styles.resendButtonDisabled
                ]}>
                  {isResending ? t('common.loading') :
                   canResend ? t('auth.emailVerification.resendButton') :
                   `${t('auth.emailVerification.resendButton')} ${resendTimer}s`}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleSkipVerification}
              style={styles.skipButton}
            >
              <Text style={styles.skipButtonText}>
                {t('auth.emailVerification.backToLogin')}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 16,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
  },
  email: {
    fontWeight: '600',
    color: COLORS.primary,
  },
  formContainer: {
    flex: 1,
  },
  verifyButton: {
    marginTop: 24,
    marginBottom: 32,
  },
  resendContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  resendText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  resendButton: {
    padding: 8,
  },
  resendButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.primary,
  },
  resendButtonDisabled: {
    color: COLORS.text.disabled,
  },
  skipButton: {
    alignItems: 'center',
    padding: 16,
  },
  skipButtonText: {
    fontSize: 16,
    color: COLORS.text.tertiary,
    textDecorationLine: 'underline',
  },
});

export default EmailVerificationScreen;