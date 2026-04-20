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
import { COLORS } from '../../constants/colors';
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

const LoginScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showGenderModal, setShowGenderModal] = useState(false);
  const [pendingUser, setPendingUser] = useState(null);

  // Replace Redux hooks with Zustand
  const { isLoading, error, loginStart, loginSuccess, loginFailure } = useAuthStore();

  const isValidEmail = (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const handleLogin = async () => {
    // Validate inputs
    if (!email.trim() || !password.trim()) {
      Alert.alert(t('common.error'), t('auth.errors.emptyFields'));
      return;
    }

    if (!isValidEmail(email)) {
      Alert.alert(t('common.error'), t('auth.errors.invalidEmail'));
      return;
    }

    // Start login process
    loginStart();
    
    try {
      // Call the login API
      const response = await authApi.login({ email, password });
      
      // If we reach here, login was successful (authApi handles store updates)
      // The RootNavigator will automatically handle navigation based on auth state
      Logger.auth(' Login successful, auth state updated, RootNavigator will handle navigation automatically');
    } catch (error) {
      // Display error message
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
        
        // Send the Google ID token to your backend
        const googleAuthData = {
          id_token: result.idToken,  // Use snake_case as expected by backend
        };
        
        Logger.auth(' Sending OAuth data to backend:', googleAuthData);
        
        // Call your backend OAuth API
        const response = await authApi.oauthLogin('google', googleAuthData);
        
        Logger.auth(' OAuth API response:', JSON.stringify(response, null, 2));
        Logger.auth(' Response needs_gender_selection:', response?.needs_gender_selection);
        Logger.auth(' Response user gender:', response?.user?.gender);
        
        // Check if gender selection is needed
        if (response && response.needs_gender_selection) {
          Logger.auth(' Gender selection needed, showing modal');
          setPendingUser(response.user);
          setShowGenderModal(true);
          // Don't navigate yet, wait for gender selection
        } else {
          Logger.auth(' No gender selection needed or user already has gender');
          Logger.auth(' Auth state updated, RootNavigator will handle navigation automatically');
        }
      } else {
        // Handle Google Sign-in error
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

    // Now that gender is selected, complete the login process
    if (pendingUser) {
      Logger.auth(' Completing login process after gender selection...');
      const token = useAuthStore.getState().token;
      const refreshToken = useAuthStore.getState().refreshToken;

      // Update auth state to trigger navigation
      loginSuccess({
        user: { ...pendingUser, gender: gender },
        token: token,
        refreshToken: refreshToken,
      });

      // Persist gender to backend so it's remembered on next login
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
    
    // User skipped gender selection but should still be logged in
    if (pendingUser) {
      Logger.auth(' Completing login process without gender selection...');
      const token = useAuthStore.getState().token;
      const refreshToken = useAuthStore.getState().refreshToken;

      // Update auth state to trigger navigation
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
        <View style={styles.header}>
          <Text style={styles.appName}>{t('auth.appName')}</Text>
           <Text style={styles.mirrorPhrase}>{t('auth.tagline')}</Text>
          <Text style={styles.appSlogan}>{t('auth.slogan')}</Text>
        </View>
        
        <View style={styles.formContainer}>
          <Text style={styles.welcomeText}>{t('auth.welcomeBack')}</Text>
          <Text style={styles.subtitle}>{t('auth.signInToContinue')}</Text>
          
          {error && (
            <View 
              style={styles.errorContainer}
              accessibilityRole={ACCESSIBILITY_ROLES.ALERT}
              accessibilityLabel={ACCESSIBILITY_LABELS.ERROR_MESSAGE}
              accessibilityLiveRegion="polite"
            >
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}
          
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>{t('auth.emailLabel')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('auth.emailPlaceholder')}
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
          
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>{t('auth.passwordLabel')}</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={styles.passwordInput}
                placeholder={t('auth.passwordPlaceholder')}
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
            <Text style={styles.forgotPasswordText}>{t('auth.forgotPasswordLink')}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={[
              styles.loginButton, 
              (isLoading || !email || !password) && styles.disabledButton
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
                color={COLORS.white} 
                size="small"
                accessibilityLabel={ACCESSIBILITY_LABELS.LOADING}
              />
            ) : (
              <Text style={styles.loginButtonText}>{t('auth.loginButton')}</Text>
            )}
          </TouchableOpacity>
          
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>{t('common.or')}</Text>
            <View style={styles.dividerLine} />
          </View>
          
          <TouchableOpacity
            style={[styles.socialButton, googleLoading && styles.disabledButton]}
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
                color={COLORS.deepTeal}
                size="small"
                accessibilityLabel={t('auth.googleSignInLoading')}
              />
            ) : (
              <Text style={styles.socialButtonText}>{t('auth.googleSignIn')}</Text>
            )}
          </TouchableOpacity>
          
          <View style={styles.registerContainer}>
            <Text style={styles.registerText}>{t('auth.noAccount')} </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate(SCREENS.REGISTER)}
              pointerEvents="auto"
              accessibilityLabel={ACCESSIBILITY_LABELS.REGISTER_BUTTON}
              accessibilityHint={ACCESSIBILITY_HINTS.REGISTER_HINT}
              accessibilityRole={ACCESSIBILITY_ROLES.BUTTON}
            >
              <Text style={styles.registerLink}>{t('auth.signUp')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Gender Selection Modal */}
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
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 30,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: 80,
    paddingBottom: 40,
    alignItems: 'center',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    elevation: 3,
  },
  appName: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.white,
    marginBottom: 2,
  },
  appSlogan: {
    fontSize: 16,
    color: COLORS.white,
    opacity: 0.9,
  },
  mirrorPhrase: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.white,
    marginBottom: 8,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  formContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 30,
  },
  welcomeText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginBottom: 24,
  },
  errorContainer: {
    backgroundColor: COLORS.error + '20', // 20% opacity
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.error,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
  },
  inputContainer: {
    marginBottom: 16,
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
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.periwinkle,
    borderRadius: 8,
    height: 50,
  },
  passwordInput: {
    flex: 1,
    height: 50,
    paddingHorizontal: 16,
    fontSize: 16,
    color: COLORS.text.primary,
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
  forgotPasswordText: {
    fontSize: 14,
    color: COLORS.deepTeal,
    fontWeight: '500',
  },
  loginButton: {
    height: 54,
    backgroundColor: COLORS.deepTeal,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
  },
  disabledButton: {
    backgroundColor: COLORS.gray,
    elevation: 0,
  },
  loginButtonText: {
    fontSize: 16,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.lightGray,
  },
  dividerText: {
    paddingHorizontal: 16,
    color: COLORS.text.secondary,
    fontSize: 14,
  },
  socialButton: {
    height: 54,
    backgroundColor: COLORS.mint + '30', // 30% opacity
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.mint,
    marginBottom: 24,
  },
  socialButtonText: {
    fontSize: 16,
    color: COLORS.deepTeal,
    fontWeight: '500',
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 12,
  },
  registerText: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  registerLink: {
    fontSize: 14,
    color: COLORS.accent,
    fontWeight: '600',
  },
});

export default LoginScreen;