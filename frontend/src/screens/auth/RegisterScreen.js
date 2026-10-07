/**
 * RegisterScreen.js
 *
 * User registration screen with comprehensive form validation, real-time feedback,
 * and accessibility features. Includes Terms of Service and Privacy Policy links.
 *
 * Features:
 * - Real-time validation for all form fields
 * - Password strength indicator
 * - Gender selection with multiple options
 * - Keyboard-aware scrolling and layout
 * - Accessibility support
 * - Terms of Service and Privacy Policy navigation
 * - Error handling and user feedback
 *
 * @component RegisterScreen
 * @requires React, react-native
 * @requires ../../constants/routes - Navigation route constants
 * @requires ../../store/zustand - Global state management
 * @requires ../../api - Authentication API services
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Keyboard
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTranslation } from 'react-i18next';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { authApi } from '../../api';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const RegisterScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [gender, setGender] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    password: false,
    confirmPassword: false,
    gender: false
  });
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollViewRef = useRef(null);

  const {
    isLoading,
    error,
    registerStart,
    registerFailure
  } = useAuthStore();

  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener('keyboardDidShow', (e) => {
      setKeyboardHeight(e.endCoordinates.height);
    });

    const keyboardDidHideListener = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });

    return () => {
      keyboardDidShowListener.remove();
      keyboardDidHideListener.remove();
    };
  }, []);

  const validateName = (name) => {
    if (!name.trim()) return t('validation.nameRequired');
    if (name.trim().length < 2) return t('validation.nameTooShort');
    if (name.trim().length > 50) return t('validation.nameTooLong');
    if (!/^[a-zA-Z\s'-]+$/.test(name.trim())) return t('validation.nameInvalidChars');
    return '';
  };

  const validateEmail = (email) => {
    if (!email.trim()) return t('validation.emailRequired');
    if (email.length > 254) return t('validation.emailTooLong');
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    if (!emailRegex.test(email.trim())) return t('validation.emailInvalid');
    return '';
  };

  const validatePassword = (password) => {
    if (!password) return t('validation.passwordRequired');
    if (password.length < 8) return t('validation.passwordTooShort');
    if (password.length > 100) return t('validation.passwordTooLong');
    if (!/(?=.*[a-z])/.test(password)) return t('validation.passwordNoLower');
    if (!/(?=.*[A-Z])/.test(password)) return t('validation.passwordNoUpper');
    if (!/(?=.*\d)/.test(password)) return t('validation.passwordNoNumber');
    return '';
  };

  const validateConfirmPassword = (confirmPassword, password) => {
    if (!confirmPassword) return t('validation.confirmPasswordRequired');
    if (confirmPassword !== password) return t('validation.passwordsMismatch');
    return '';
  };

  const validateGender = (gender) => {
    if (!gender) return t('validation.genderRequired');
    const validGenders = ['male', 'female', 'other', 'prefer_not_to_say'];
    if (!validGenders.includes(gender)) return t('validation.genderInvalid');
    return '';
  };

  const handleNameChange = (text) => {
    const cleanedName = text.replace(/^\s+/, '').slice(0, 50);
    setName(cleanedName);
    if (touched.name) {
      const error = validateName(cleanedName);
      setErrors(prev => ({ ...prev, name: error }));
    }
  };

  const handleEmailChange = (text) => {
    const cleanedEmail = text.trim().toLowerCase();
    setEmail(cleanedEmail);
    if (touched.email) {
      const error = validateEmail(cleanedEmail);
      setErrors(prev => ({ ...prev, email: error }));
    }
  };

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (touched.password) {
      const error = validatePassword(text);
      setErrors(prev => ({ ...prev, password: error }));
    }
    if (touched.confirmPassword) {
      const confirmError = validateConfirmPassword(confirmPassword, text);
      setErrors(prev => ({ ...prev, confirmPassword: confirmError }));
    }
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (touched.confirmPassword) {
      const error = validateConfirmPassword(text, password);
      setErrors(prev => ({ ...prev, confirmPassword: error }));
    }
  };

  const handleGenderChange = (selectedGender) => {
    setGender(selectedGender);
    if (touched.gender) {
      const error = validateGender(selectedGender);
      setErrors(prev => ({ ...prev, gender: error }));
    }
  };

  const handleNameBlur = () => {
    setTouched(prev => ({ ...prev, name: true }));
    const error = validateName(name);
    setErrors(prev => ({ ...prev, name: error }));
  };

  const handleEmailBlur = () => {
    setTouched(prev => ({ ...prev, email: true }));
    const error = validateEmail(email);
    setErrors(prev => ({ ...prev, email: error }));
  };

  const handlePasswordBlur = () => {
    setTouched(prev => ({ ...prev, password: true }));
    const error = validatePassword(password);
    setErrors(prev => ({ ...prev, password: error }));
  };

  const handleConfirmPasswordBlur = () => {
    setTouched(prev => ({ ...prev, confirmPassword: true }));
    const error = validateConfirmPassword(confirmPassword, password);
    setErrors(prev => ({ ...prev, confirmPassword: error }));
  };

  const handleGenderBlur = () => {
    setTouched(prev => ({ ...prev, gender: true }));
    const error = validateGender(gender);
    setErrors(prev => ({ ...prev, gender: error }));
  };

  const validate = () => {
    const newErrors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validatePassword(password),
      confirmPassword: validateConfirmPassword(confirmPassword, password),
      gender: validateGender(gender)
    };

    Object.keys(newErrors).forEach(key => {
      if (!newErrors[key]) delete newErrors[key];
    });

    setErrors(newErrors);
    setTouched({
      name: true,
      email: true,
      password: true,
      confirmPassword: true,
      gender: true
    });

    return Object.keys(newErrors).length === 0;
  };

  const isFormValid = () => {
    return name && email && password && confirmPassword && gender &&
           !errors.name && !errors.email && !errors.password &&
           !errors.confirmPassword && !errors.gender;
  };

  const getPasswordStrength = (password) => {
    let strength = 0;
    if (password.length >= 8) strength++;
    if (/(?=.*[a-z])/.test(password)) strength++;
    if (/(?=.*[A-Z])/.test(password)) strength++;
    if (/(?=.*\d)/.test(password)) strength++;
    if (/(?=.*[!@#$%^&*])/.test(password)) strength++;

    if (strength < 2) return t('auth.register.passwordStrengthWeak');
    if (strength < 4) return t('auth.register.passwordStrengthMedium');
    return t('auth.register.passwordStrengthStrong');
  };

  const handleRegister = async () => {
    if (validate()) {
      const sanitizedData = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: password.trim(),
        password_confirmation: confirmPassword.trim(),
        gender: gender
      };

      if (!sanitizedData.name || !sanitizedData.email || !sanitizedData.password ||
          !sanitizedData.password_confirmation || !sanitizedData.gender) {
        Alert.alert(t('common.error'), t('auth.register.errors.fillAllFields'));
        return;
      }

      registerStart();

      try {
        await authApi.register(sanitizedData);
        useAuthStore.getState().clearLoading();

        navigation.navigate(SCREENS.EMAIL_VERIFICATION, {
          email: sanitizedData.email,
        });
      } catch (error) {
        let errorMessage = 'Registration failed. Please try again.';

        if (error.responseData?.errors) {
          const validationErrors = error.responseData.errors;
          const errorFields = Object.keys(validationErrors);
          if (errorFields.length > 0) {
            const newErrors = {};
            errorFields.forEach(field => { newErrors[field] = validationErrors[field][0]; });
            setErrors(newErrors);
            errorMessage = validationErrors[errorFields[0]][0];
          }
        } else if (error.responseData?.detail) {
          errorMessage = error.responseData.detail;
          const detail = errorMessage.toLowerCase();
          if (detail.includes('email') && detail.includes('registered')) {
            setErrors(prev => ({ ...prev, email: errorMessage }));
            setTouched(prev => ({ ...prev, email: true }));
          }
        } else if (error.responseData?.message) {
          errorMessage = error.responseData.message;
        } else if (error.message?.includes('Network')) {
          errorMessage = t('auth.register.errors.networkError');
        } else if (error.message) {
          errorMessage = error.message;
        }

        registerFailure(errorMessage);
        Alert.alert(t('auth.register.errors.registrationFailed'), errorMessage);
      }
    } else {
      Alert.alert(t('auth.register.errors.validationError'), t('auth.register.errors.fixErrors'));
    }
  };

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';
  const errorColor = '#FF3B30';

  return (
    <KeyboardAvoidingView
      style={[{ flex: 1, marginTop: 40 }, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 50 : 0}
    >
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(100, keyboardHeight / 2) }
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        enableOnAndroid={true}
      >
        <View style={styles.header}>
          <Text style={[E.authTitle, { marginBottom: 8 }]}>{t('auth.register.title')}</Text>
          <Text style={E.bodySmall}>{t('auth.register.subtitle')}</Text>
        </View>

        <View style={styles.formContainer}>
          {/* Name */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.register.nameLabel').toUpperCase()}</Text>
            <TextInput
              style={[
                E.input,
                errors.name && touched.name && { borderColor: errorColor }
              ]}
              placeholder={t('auth.register.namePlaceholder')}
              placeholderTextColor={theme.text.secondary}
              value={name}
              onChangeText={handleNameChange}
              onBlur={handleNameBlur}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              maxLength={50}
              accessible={true}
              accessibilityLabel="Full name input field"
              accessibilityHint="Enter your full name here"
            />
            {errors.name && touched.name && (
              <Text style={E.inputErrorText}>{errors.name}</Text>
            )}
          </View>

          {/* Email */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.register.emailLabel').toUpperCase()}</Text>
            <TextInput
              style={[
                E.input,
                errors.email && touched.email && { borderColor: errorColor }
              ]}
              placeholder={t('auth.register.emailPlaceholder')}
              placeholderTextColor={theme.text.secondary}
              value={email}
              onChangeText={handleEmailChange}
              onBlur={handleEmailBlur}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              accessible={true}
              accessibilityLabel="Email input field"
              accessibilityHint="Enter your email address here"
            />
            {errors.email && touched.email && (
              <Text style={E.inputErrorText}>{errors.email}</Text>
            )}
          </View>

          {/* Password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.register.passwordLabel').toUpperCase()}</Text>
            <View style={[
              E.input,
              styles.passwordRow,
              { paddingVertical: 0, paddingHorizontal: 0 },
              errors.password && touched.password && { borderColor: errorColor }
            ]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('auth.register.passwordPlaceholder')}
                placeholderTextColor={theme.text.secondary}
                value={password}
                onChangeText={handlePasswordChange}
                onBlur={handlePasswordBlur}
                secureTextEntry={!showPassword}
                autoComplete="password-new"
                textContentType="newPassword"
                maxLength={100}
                accessible={true}
                accessibilityLabel="Password input field"
                accessibilityHint="Create a strong password with at least 8 characters, including uppercase, lowercase, and numbers"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(prev => !prev)}
                accessibilityLabel={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} size={18} color={theme.text.secondary} />
              </TouchableOpacity>
            </View>
            {errors.password && touched.password && (
              <Text style={E.inputErrorText}>{errors.password}</Text>
            )}
            {!errors.password && touched.password && password && (
              <Text style={[E.caption, { marginTop: 4 }]}>
                {t('auth.register.passwordStrengthLabel')}{getPasswordStrength(password)}
              </Text>
            )}
          </View>

          {/* Confirm Password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.register.confirmPasswordLabel').toUpperCase()}</Text>
            <View style={[
              E.input,
              styles.passwordRow,
              { paddingVertical: 0, paddingHorizontal: 0 },
              errors.confirmPassword && touched.confirmPassword && { borderColor: errorColor }
            ]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('auth.register.confirmPasswordPlaceholder')}
                placeholderTextColor={theme.text.secondary}
                value={confirmPassword}
                onChangeText={handleConfirmPasswordChange}
                onBlur={handleConfirmPasswordBlur}
                secureTextEntry={!showConfirmPassword}
                autoComplete="password-new"
                textContentType="newPassword"
                maxLength={100}
                accessible={true}
                accessibilityLabel="Confirm password input field"
                accessibilityHint="Re-enter your password to confirm"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowConfirmPassword(prev => !prev)}
                accessibilityLabel={showConfirmPassword ? t('auth.register.hideConfirmPassword') : t('auth.register.showConfirmPassword')}
              >
                <Icon name={showConfirmPassword ? 'eye-off' : 'eye'} size={18} color={theme.text.secondary} />
              </TouchableOpacity>
            </View>
            {errors.confirmPassword && touched.confirmPassword && (
              <Text style={E.inputErrorText}>{errors.confirmPassword}</Text>
            )}
          </View>

          {/* Gender Selection */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('auth.register.genderLabel').toUpperCase()}</Text>
            <View style={styles.genderContainer}>
              {[
                { key: 'male', label: t('auth.register.genderMale') },
                { key: 'female', label: t('auth.register.genderFemale') },
                { key: 'other', label: t('auth.register.genderOther') },
                { key: 'prefer_not_to_say', label: t('auth.register.genderPreferNot') },
              ].map(({ key, label }) => (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.genderOption,
                    {
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: gender === key ? theme.primary : hairlineColor,
                      backgroundColor: gender === key ? theme.primary : 'transparent',
                    },
                    errors.gender && touched.gender && { borderColor: errorColor }
                  ]}
                  onPress={() => handleGenderChange(key)}
                  activeOpacity={0.8}
                  accessible={true}
                  accessibilityLabel={`${label} gender option`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: gender === key }}
                >
                  <Text style={[
                    E.label,
                    { color: gender === key ? theme.white : theme.text.primary, letterSpacing: 1.5 }
                  ]}>
                    {label.toUpperCase()}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            {errors.gender && touched.gender && (
              <Text style={E.inputErrorText}>{errors.gender}</Text>
            )}
          </View>

          {/* Register button */}
          <TouchableOpacity
            style={[
              E.btnFilled,
              E.btnFullWidth,
              styles.mainButton,
              (!isFormValid() || isLoading) && {
                backgroundColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'
              }
            ]}
            onPress={handleRegister}
            disabled={!isFormValid() || isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color={theme.white} size="small" />
            ) : (
              <Text style={E.btnText}>{t('auth.register.registerButton').toUpperCase()}</Text>
            )}
          </TouchableOpacity>

          <View style={E.authSwitch}>
            <Text style={E.authSwitchTxt}>{t('auth.register.haveAccount')}</Text>
            <TouchableOpacity onPress={() => navigation.navigate(SCREENS.LOGIN)}>
              <Text style={E.authSwitchLink}>{t('auth.register.signIn')}</Text>
            </TouchableOpacity>
          </View>

          {/* Terms */}
          <View style={[styles.termsContainer, {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
            backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
          }]}>
            <View style={styles.termsTextContainer}>
              <Text style={E.bodySmall}>{t('auth.register.termsPrefix')}</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate(SCREENS.TERMS_OF_SERVICE)}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('auth.register.termsLink')}
                accessibilityHint="Tap to view Terms of Service"
                style={styles.termsLinkButton}
              >
                <Text style={[E.bodySmall, { color: theme.primary, textDecorationLine: 'underline' }]}>
                  {t('auth.register.termsLink')}
                </Text>
              </TouchableOpacity>
              <Text style={E.bodySmall}>{t('auth.register.termsAnd')}</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate(SCREENS.PRIVACY_POLICY)}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('auth.register.privacyLink')}
                accessibilityHint="Tap to view Privacy Policy"
                style={styles.termsLinkButton}
              >
                <Text style={[E.bodySmall, { color: theme.primary, textDecorationLine: 'underline' }]}>
                  {t('auth.register.privacyLink')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    flexGrow: 1,
    paddingTop: 60,
    paddingBottom: 100,
    minHeight: '100%',
  },
  header: {
    paddingHorizontal: 24,
    marginBottom: 30,
  },
  formContainer: {
    paddingHorizontal: 24,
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
    paddingHorizontal: 14,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  genderContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
    justifyContent: 'space-between',
  },
  genderOption: {
    width: '48%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 8,
    minHeight: 44,
    // No borderRadius — square editorial chips
  },
  mainButton: {
    marginTop: 8,
    marginBottom: 24,
    height: 50,
  },
  termsContainer: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginTop: 8,
    marginBottom: 16,
    // No borderRadius
  },
  termsTextContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  termsLinkButton: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
});

export default RegisterScreen;
