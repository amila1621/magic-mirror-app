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
  Alert,
  SafeAreaView,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SCREENS } from '../../constants/routes';
import { authApi } from '../../api';
import { EyeIcon, EyeSlashIcon } from '../../utils/MaterialIcons';
import { BackIcon } from '../../utils/MaterialIcons';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const ResetPasswordScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const { token } = route.params || {};

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const validate = () => {
    const newErrors = {};
    if (!password) {
      newErrors.password = t('validation.passwordRequired');
    } else if (password.length < 8) {
      newErrors.password = t('validation.passwordTooShort');
    }
    if (!confirmPassword) {
      newErrors.confirmPassword = t('validation.confirmPasswordRequired');
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = t('validation.passwordsMismatch');
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleReset = async () => {
    if (!token || typeof token !== 'string' || token.trim().length === 0) {
      Alert.alert(t('common.error'), 'Invalid or missing reset token. Please request a new password reset link.');
      return;
    }
    if (!validate()) return;

    setIsLoading(true);
    try {
      await authApi.resetPassword({ token, password, password_confirmation: confirmPassword });
      Alert.alert(
        t('auth.resetPassword.title'),
        'Your password has been reset successfully. Please sign in with your new password.',
        [{ text: t('auth.loginButton'), onPress: () => navigation.navigate(SCREENS.LOGIN) }]
      );
    } catch (error) {
      const message = error.responseData?.detail || error.message || 'Failed to reset password. The link may have expired.';
      Alert.alert(t('common.error'), message);
    } finally {
      setIsLoading(false);
    }
  };

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';
  const errorColor = '#FF3B30';

  return (
    <SafeAreaView style={[{ flex: 1, backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={10}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Square header — no radius, no elevation */}
          <View style={[styles.header, { backgroundColor: theme.primary }]}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.navigate(SCREENS.LOGIN)}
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
              <Text style={[E.authTitle, { textAlign: 'center', marginBottom: 10 }]}>
                {t('auth.resetPassword.title')}
              </Text>
              <Text style={[E.bodySmall, { textAlign: 'center', lineHeight: 22 }]}>
                {t('auth.resetPassword.subtitle')}
              </Text>
            </View>

            {/* New Password */}
            <View style={E.inputWrap}>
              <Text style={E.inputLabel}>
                {t('auth.resetPassword.newPasswordLabel').toUpperCase()}
              </Text>
              <View style={[
                E.input,
                styles.passwordRow,
                { paddingVertical: 0, paddingHorizontal: 0 },
                errors.password && { borderColor: errorColor }
              ]}>
                <TextInput
                  style={[styles.passwordInput, { color: theme.text.primary }]}
                  placeholder={t('auth.passwordPlaceholder')}
                  placeholderTextColor={theme.text.secondary}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={setPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeIcon /> : <EyeSlashIcon />}
                </TouchableOpacity>
              </View>
              {errors.password && (
                <Text style={E.inputErrorText}>{errors.password}</Text>
              )}
            </View>

            {/* Confirm Password */}
            <View style={E.inputWrap}>
              <Text style={E.inputLabel}>
                {t('auth.resetPassword.confirmPasswordLabel').toUpperCase()}
              </Text>
              <View style={[
                E.input,
                styles.passwordRow,
                { paddingVertical: 0, paddingHorizontal: 0 },
                errors.confirmPassword && { borderColor: errorColor }
              ]}>
                <TextInput
                  style={[styles.passwordInput, { color: theme.text.primary }]}
                  placeholder={t('auth.register.confirmPasswordPlaceholder')}
                  placeholderTextColor={theme.text.secondary}
                  secureTextEntry={!showConfirmPassword}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  onSubmitEditing={handleReset}
                />
                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                >
                  {showConfirmPassword ? <EyeIcon /> : <EyeSlashIcon />}
                </TouchableOpacity>
              </View>
              {errors.confirmPassword && (
                <Text style={E.inputErrorText}>{errors.confirmPassword}</Text>
              )}
            </View>

            {/* Reset button */}
            <TouchableOpacity
              style={[
                E.btnFilled,
                E.btnFullWidth,
                styles.actionButton,
                (isLoading || !password || !confirmPassword) && {
                  backgroundColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'
                }
              ]}
              onPress={handleReset}
              disabled={isLoading || !password || !confirmPassword}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.white} size="small" />
              ) : (
                <Text style={E.btnText}>{t('auth.resetPassword.resetButton').toUpperCase()}</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.backToLogin}
              onPress={() => navigation.navigate(SCREENS.LOGIN)}
            >
              <Text style={[E.label, { color: theme.primary, letterSpacing: 1.5 }]}>
                {t('auth.forgotPassword.backToLogin').toUpperCase()}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
    marginBottom: 32,
    alignItems: 'center',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  passwordInput: {
    flex: 1,
    height: 50,
    paddingHorizontal: 16,
    fontSize: 14,
  },
  eyeButton: {
    paddingHorizontal: 16,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButton: {
    height: 50,
    marginTop: 8,
    marginBottom: 20,
  },
  backToLogin: {
    alignItems: 'center',
    padding: 12,
  },
});

export default ResetPasswordScreen;
