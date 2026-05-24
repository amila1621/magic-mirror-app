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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { EyeIcon, EyeSlashIcon } from '../../utils/MaterialIcons';
import { authApi } from '../../api';
import {
  ACCESSIBILITY_LABELS,
  ACCESSIBILITY_HINTS,
  ACCESSIBILITY_ROLES,
  announceForAccessibility
} from '../../utils/accessibility';
import googleSignInService from '../../services/googleSignInService';
import GenderSelectionModal from '../../components/GenderSelectionModal';
import Logger from '../../utils/logger';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const LoginScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);

  const { isLoading, error, loginStart, loginSuccess, loginFailure } = useAuthStore();

  const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert(t('common.error'), t('auth.errors.emptyFields'));
      return;
    }

    if (!isValidEmail(email)) {
      Alert.alert(t('common.error'), t('auth.errors.invalidEmail'));
      return;
    }

    loginStart();

    try {
      const response = await authApi.login({ email, password });
      Logger.auth(' Login successful, auth state updated, RootNavigator will handle navigation automatically');
    } catch (error) {
      let errorMessage = 'Login failed. Please check your credentials and try again.';

      if (error.responseData && error.responseData.message) {
        errorMessage = error.responseData.message;
      }

      loginFailure(errorMessage);
      Alert.alert(t('auth.errors.loginFailed'), errorMessage);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);

    try {
      Logger.auth(' Starting Google Sign-In...');
      const result = await googleSignInService.signIn();

      Logger.auth(' Google Sign-In result:', result);

      if (result.success) {
        Logger.auth(' Google Sign-In successful, ID Token:', result.idToken ? 'Present' : 'Missing');

        if (!result.idToken) {
          Logger.error('🔴 No ID token received from Google Sign-In');
          Alert.alert(t('auth.errors.googleFailed'), t('auth.errors.googleNoToken'));
          return;
        }

        const googleAuthData = {
          id_token: result.idToken,
        };

        Logger.auth(' Sending OAuth data to backend:', googleAuthData);

        const response = await authApi.oauthLogin('google', googleAuthData);

        Logger.auth(' OAuth API response:', JSON.stringify(response, null, 2));
        Logger.auth(' Response needs_gender_selection:', response?.needs_gender_selection);
        Logger.auth(' Response user gender:', response?.user?.gender);

        if (response && response.needs_gender_selection) {
          Logger.auth(' Gender selection needed, showing modal');
          setPendingUser(response.user);
          setShowGenderModal(true);
        } else {
          Logger.auth(' No gender selection needed or user already has gender');
          Logger.auth(' Auth state updated, RootNavigator will handle navigation automatically');
        }
      } else {
        Alert.alert(t('auth.errors.googleFailed'), result.error || t('auth.errors.genericError'));
      }
    } catch (error) {
      Logger.error('Google Sign-in error:', error);
      Alert.alert(t('auth.errors.googleFailed'), t('auth.errors.genericError'));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGenderSelected = async (gender) => {
    Logger.auth(' Gender selected:', gender);

    if (pendingUser) {
      Logger.auth(' Completing login process after gender selection...');
      const token = useAuthStore.getState().token;
      const refreshToken = useAuthStore.getState().refreshToken;

      loginSuccess({
        user: { ...pendingUser, gender: gender },
        token: token,
        refreshToken: refreshToken,
      });

      try {
        await authApi.updateGender(gender);
        Logger.auth(' Gender saved to backend successfully');
      } catch (err) {
        Logger.warn(' Failed to save gender to backend:', err?.message);
      }

      Logger.auth(' Login completed with gender selection');
    }

    setShowGenderModal(false);
    setPendingUser(null);
  };

  const handleGenderModalClose = async () => {
    Logger.auth(' Gender modal closed without selection');

    if (pendingUser) {
      Logger.auth(' Completing login process without gender selection...');
      const token = useAuthStore.getState().token;
      const refreshToken = useAuthStore.getState().refreshToken;

      loginSuccess({
        user: pendingUser,
        token: token,
        refreshToken: refreshToken,
      });
      Logger.auth(' Login completed without gender selection');
    }

    setShowGenderModal(false);
    setPendingUser(null);
  };

  const hairlineBorder = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';

  return (
    <KeyboardAvoidingView
      style={[E.authContainer, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={10}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Hero header — square, no radius, primary bg */}
        <View style={[styles.header, { backgroundColor: theme.primary }]}>
          <Text style={[E.authLogo, { color: theme.white, fontSize: 26, letterSpacing: 5 }]}>
            {t('auth.appName')}
          </Text>
          <Text style={[styles.mirrorPhrase, { color: theme.white }]}>
            {t('auth.tagline')}
          </Text>
          <Text style={[E.authTagline, { color: isDarkMode ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.85)', marginBottom: 0 }]}>
            {t('auth.slogan')}
          </Text>
        </View>

        <View style={[styles.formContainer, { backgroundColor: theme.background }]}>
          <Text style={[E.authTitle, { marginBottom: 4 }]}>{t('auth.welcomeBack')}</Text>
          <Text style={[E.bodySmall, { marginBottom: 24 }]}>{t('auth.signInToContinue')}</Text>

          {error && (
            <View
              style={[styles.errorContainer, { borderColor: theme.error, backgroundColor: isDarkMode ? 'rgba(229,90,106,0.12)' : 'rgba(255,59,48,0.06)' }]}
              accessibilityRole={ACCESSIBILITY_ROLES.ALERT}
              accessibilityLabel={ACCESSIBILITY_LABELS.ERROR_MESSAGE}
              accessibilityLiveRegion="polite"
            >
              <Text style={E.inputErrorText}>{error}</Text>
            </View>
          )}

          {/* Email */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.emailLabel').toUpperCase()}</Text>
            <TextInput
              style={[E.input, { color: theme.text.primary }]}
              placeholder={t('auth.emailPlaceholder')}
              placeholderTextColor={theme.text.secondary}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={ACCESSIBILITY_LABELS.EMAIL_INPUT}
              accessibilityHint={ACCESSIBILITY_HINTS.EMAIL_HINT}
              accessibilityRole={ACCESSIBILITY_ROLES.TEXT}
              returnKeyType="next"
              autoComplete="email"
            />
          </View>

          {/* Password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.passwordLabel').toUpperCase()}</Text>
            <View style={[E.input, styles.passwordRow, { paddingVertical: 0, paddingHorizontal: 0 }]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('auth.passwordPlaceholder')}
                placeholderTextColor={theme.text.secondary}
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={ACCESSIBILITY_LABELS.PASSWORD_INPUT}
                accessibilityHint={ACCESSIBILITY_HINTS.PASSWORD_HINT}
                accessibilityRole={ACCESSIBILITY_ROLES.TEXT}
                returnKeyType="go"
                autoComplete="password"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
                pointerEvents="auto"
                accessibilityLabel={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                accessibilityHint={showPassword ? 'Tap to hide password' : 'Tap to show password'}
                accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
              >
                {showPassword ? <EyeIcon /> : <EyeSlashIcon />}
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.forgotPasswordButton}
            onPress={() => navigation.navigate(SCREENS.FORGOT_PASSWORD)}
            pointerEvents="auto"
            accessibilityLabel={ACCESSIBILITY_LABELS.FORGOT_PASSWORD_BUTTON}
            accessibilityHint="Tap to reset your password"
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
          >
            <Text style={[E.label, { color: theme.primary, letterSpacing: 1.5 }]}>
              {t('auth.forgotPasswordLink').toUpperCase()}
            </Text>
          </TouchableOpacity>

          {/* Primary login button */}
          <TouchableOpacity
            style={[
              E.btnFilled,
              E.btnFullWidth,
              styles.mainButton,
              (isLoading || !email || !password) && { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)' }
            ]}
            onPress={handleLogin}
            disabled={isLoading || !email || !password}
            pointerEvents={isLoading || !email || !password ? 'none' : 'auto'}
            accessibilityLabel={ACCESSIBILITY_LABELS.LOGIN_BUTTON}
            accessibilityHint={ACCESSIBILITY_HINTS.LOGIN_HINT}
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            accessibilityState={{
              disabled: isLoading || !email || !password,
              busy: isLoading
            }}
          >
            {isLoading ? (
              <ActivityIndicator
                color={theme.white}
                size="small"
                accessibilityLabel={ACCESSIBILITY_LABELS.LOADING}
              />
            ) : (
              <Text style={E.btnText}>{t('auth.loginButton').toUpperCase()}</Text>
            )}
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.divider}>
            <View style={[styles.dividerLine, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]} />
            <Text style={[E.label, { paddingHorizontal: 16 }]}>{t('common.or').toUpperCase()}</Text>
            <View style={[styles.dividerLine, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]} />
          </View>

          {/* Google button — outline style */}
          <TouchableOpacity
            style={[
              E.btnOutline,
              E.btnFullWidth,
              styles.mainButton,
              { borderColor: theme.text.primary },
              googleLoading && { opacity: 0.45 }
            ]}
            onPress={handleGoogleSignIn}
            disabled={googleLoading}
            pointerEvents={googleLoading ? 'none' : 'auto'}
            accessibilityLabel={t('auth.googleSignIn')}
            accessibilityHint="Tap to sign in with Google account"
            accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            accessibilityState={{
              disabled: googleLoading,
              busy: googleLoading
            }}
          >
            {googleLoading ? (
              <ActivityIndicator
                color={theme.text.primary}
                size="small"
                accessibilityLabel={t('auth.googleSignInLoading')}
              />
            ) : (
              <Text style={E.btnTextDark}>{t('auth.googleSignIn').toUpperCase()}</Text>
            )}
          </TouchableOpacity>

          <View style={E.authSwitch}>
            <Text style={E.authSwitchTxt}>{t('auth.noAccount')} </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate(SCREENS.REGISTER)}
              pointerEvents="auto"
              accessibilityLabel={ACCESSIBILITY_LABELS.REGISTER_BUTTON}
              accessibilityHint={ACCESSIBILITY_HINTS.REGISTER_HINT}
              accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            >
              <Text style={E.authSwitchLink}>{t('auth.signUp')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <GenderSelectionModal
        visible={showGenderModal}
        onClose={handleGenderModalClose}
        onGenderSelected={handleGenderSelected}
        userName={pendingUser?.name || 'there'}
      />
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 30,
  },
  header: {
    paddingTop: 80,
    paddingBottom: 40,
    alignItems: 'center',
    // No borderRadius — square editorial header
  },
  mirrorPhrase: {
    fontSize: 18,
    fontWeight: '300',
    letterSpacing: 3,
    marginBottom: 8,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  formContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  errorContainer: {
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 16,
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
  forgotPasswordButton: {
    alignSelf: 'flex-end',
    marginBottom: 24,
  },
  mainButton: {
    marginBottom: 16,
    height: 50,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
    marginBottom: 16,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
});

export default LoginScreen;
