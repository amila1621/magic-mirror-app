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
  Platform
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { authApi } from '../../api';
import { Input, Button } from '../../design-system';
import AccessibleScreen from '../../components/AccessibleScreen';

const EmailVerificationScreen = ({ navigation, route }) => {
  const [verificationCode, setVerificationCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [canResend, setCanResend] = useState(true);
  const [resendTimer, setResendTimer] = useState(0);
  const [error, setError] = useState('');

  const { email } = route.params || {};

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
      setError('Please enter the verification code');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const response = await authApi.verifyEmail(verificationCode.trim());
      
      if (response.success) {
        Alert.alert(
          'Success',
          'Your email has been verified successfully!',
          [
            {
              text: 'Continue',
              onPress: () => navigation.navigate(SCREENS.MAIN)
            }
          ]
        );
      } else {
        setError(response.message || 'Invalid verification code');
      }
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
      const response = await authApi.sendEmailVerification();
      
      if (response.success) {
        Alert.alert('Success', 'A new verification code has been sent to your email.');
        setCanResend(false);
        setResendTimer(60); // 60 seconds cooldown
      } else {
        setError(response.message || 'Failed to resend verification code');
      }
    } catch (error) {
      setError(error.message || 'Failed to resend verification code');
    } finally {
      setIsResending(false);
    }
  };

  const handleSkipVerification = () => {
    Alert.alert(
      'Skip Verification',
      'You can verify your email later from the settings. Are you sure you want to continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => navigation.navigate(SCREENS.MAIN)
        }
      ]
    );
  };

  return (
    <AccessibleScreen
      title="Email Verification"
      announcement="Email verification screen"
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.title}>Verify Your Email</Text>
            <Text style={styles.subtitle}>
              We've sent a verification code to{'\n'}
              <Text style={styles.email}>{email}</Text>
            </Text>
          </View>

          <View style={styles.formContainer}>
            <Input
              label="Verification Code"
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
              title={isLoading ? 'Verifying...' : 'Verify Email'}
              onPress={handleVerifyEmail}
              disabled={isLoading || !verificationCode.trim()}
              loading={isLoading}
              style={styles.verifyButton}
            />

            <View style={styles.resendContainer}>
              <Text style={styles.resendText}>
                Didn't receive the code?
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
                  {isResending ? 'Sending...' : 
                   canResend ? 'Resend Code' : 
                   `Resend in ${resendTimer}s`}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleSkipVerification}
              style={styles.skipButton}
            >
              <Text style={styles.skipButtonText}>
                Skip for now
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </AccessibleScreen>
  );
};

const styles = StyleSheet.create({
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