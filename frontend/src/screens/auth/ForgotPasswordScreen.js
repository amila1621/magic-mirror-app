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
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { authApi } from '../../api';
import { BackIcon } from '../../utils/MaterialIcons';

const ForgotPasswordScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [touched, setTouched] = useState({ email: false });
  const [isLoading, setIsLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  // Enhanced email validation
  const isValidEmail = (email) => {
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    return emailRegex.test(email.trim());
  };

  // Email validation with detailed error messages
  const validateEmail = (email) => {
    if (!email.trim()) return t('validation.emailRequired');
    if (email.length > 254) return t('validation.emailTooLong');
    if (!isValidEmail(email)) return t('validation.emailInvalid');
    return '';
  };

  // Real-time validation
  const handleEmailChange = (text) => {
    // Remove leading/trailing spaces and convert to lowercase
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
    // Mark email field as touched to show validation errors
    setTouched({ email: true });
    
    // Validate email
    const emailValidationError = validateEmail(email);
    setEmailError(emailValidationError);
    
    // Stop if there are validation errors
    if (emailValidationError) {
      Alert.alert(t('common.error'), t('validation.emailInvalid'));
      return;
    }

    // Additional security check - sanitize input
    const sanitizedEmail = email.trim().toLowerCase();

    if (!sanitizedEmail) {
      Alert.alert(t('common.error'), t('validation.emailRequired'));
      return;
    }

    // Start loading
    setIsLoading(true);
    
    try {
      // Call the forgot password API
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
      // Display error message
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

  if (emailSent) {
    return (
      <View style={styles.container}>
        <View style={styles.successContainer}>
          <View style={styles.successIcon}>
            <Text style={styles.successIconText}>✓</Text>
          </View>
          <Text style={styles.successTitle}>{t('auth.forgotPassword.title')}</Text>
          <Text style={styles.successMessage}>
            {t('auth.forgotPassword.instructions')}
          </Text>
          <TouchableOpacity
            style={styles.backToLoginButton}
            onPress={handleBackToLogin}
          >
            <Text style={styles.backToLoginButtonText}>{t('auth.forgotPassword.backToLogin')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView 
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={10}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header with back button */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <BackIcon size={24} color={COLORS.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('auth.resetPassword.title')}</Text>
          <View style={styles.backButtonPlaceholder} />
        </View>
        
        <View style={styles.formContainer}>
          <View style={styles.titleContainer}>
            <Text style={styles.title}>{t('auth.forgotPassword.title')}</Text>
            <Text style={styles.subtitle}>
              {t('auth.forgotPassword.instructions')}
            </Text>
          </View>
          
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>{t('auth.emailLabel')}</Text>
            <TextInput
              style={[
                styles.input,
                emailError && touched.email && styles.inputError
              ]}
              placeholder={t('auth.emailPlaceholder')}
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
              <Text style={styles.fieldErrorText}>{emailError}</Text>
            )}
          </View>
          
          <TouchableOpacity
            style={[
              styles.sendButton,
              (isLoading || !email || !!emailError) && styles.disabledButton
            ]}
            onPress={handleSendResetEmail}
            disabled={isLoading || !email || !!emailError}
          >
            {isLoading ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.sendButtonText}>{t('auth.forgotPassword.sendButton')}</Text>
            )}
          </TouchableOpacity>
          
          <View style={styles.loginContainer}>
            <Text style={styles.loginText}>{t('auth.forgotPassword.backToLogin')} </Text>
            <TouchableOpacity
              onPress={handleBackToLogin}
              disabled={isLoading}
            >
              <Text style={styles.loginLink}>{t('auth.loginButton')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 60,
    paddingBottom: 30,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    elevation: 3,
  },
  backButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  backButtonPlaceholder: {
    width: 40, // Same width as back button to center the title
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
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
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: 20,
  },
  inputContainer: {
    marginBottom: 24,
  },
  inputLabel: {
    fontSize: 14,
    color: COLORS.text.primary,
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    height: 50,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.periwinkle,
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 16,
    color: COLORS.text.primary,
  },
  inputError: {
    borderColor: COLORS.error,
    borderWidth: 1.5,
  },
  fieldErrorText: {
    color: COLORS.error,
    fontSize: 12,
    marginTop: 4,
    marginLeft: 4,
  },
  sendButton: {
    height: 54,
    backgroundColor: COLORS.deepTeal,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
    marginBottom: 24,
  },
  disabledButton: {
    backgroundColor: COLORS.gray,
    elevation: 0,
  },
  sendButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
  },
  loginText: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  loginLink: {
    fontSize: 14,
    color: COLORS.accent,
    fontWeight: '600',
  },
  // Success screen styles
  successContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: COLORS.background,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.success || COLORS.deepTeal,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  successIconText: {
    fontSize: 36,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  successTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
    textAlign: 'center',
  },
  successMessage: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 40,
    paddingHorizontal: 20,
  },
  backToLoginButton: {
    height: 54,
    backgroundColor: COLORS.deepTeal,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    elevation: 2,
  },
  backToLoginButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: 'bold',
  },
});

export default ForgotPasswordScreen;
