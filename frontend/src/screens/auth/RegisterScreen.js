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
 * @requires ../../constants/colors - App color scheme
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
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { authApi } from '../../api';

const RegisterScreen = ({ navigation }) => {
  const { t } = useTranslation();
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
  
  // Use Zustand auth store
  const { 
    isLoading, 
    error,
    registerStart, 
    registerFailure 
  } = useAuthStore();

  // Handle keyboard events to prevent layout jumping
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

  // Enhanced validation functions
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

  // Real-time validation handlers
  const handleNameChange = (text) => {
    // Remove leading/trailing spaces and limit to reasonable length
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
    
    // Also revalidate confirm password if it's been touched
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

  // Blur handlers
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

  // Enhanced validation function
  const validate = () => {
    const newErrors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validatePassword(password),
      confirmPassword: validateConfirmPassword(confirmPassword, password),
      gender: validateGender(gender)
    };
    
    // Remove empty error strings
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

  // Check if form is valid
  const isFormValid = () => {
    return name && email && password && confirmPassword && gender &&
           !errors.name && !errors.email && !errors.password && 
           !errors.confirmPassword && !errors.gender;
  };

  // Password strength indicator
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
      // Sanitize inputs before sending to API
      const sanitizedData = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password: password.trim(),
        password_confirmation: confirmPassword.trim(),
        gender: gender
      };
      
      // Final validation check
      if (!sanitizedData.name || !sanitizedData.email || !sanitizedData.password ||
          !sanitizedData.password_confirmation || !sanitizedData.gender) {
        Alert.alert(t('common.error'), t('auth.register.errors.fillAllFields'));
        return;
      }
      
      // Start registration process
      registerStart();
      
      try {
        // Call register API — stores token+user silently but does NOT log in yet
        await authApi.register(sanitizedData);

        // Reset loading state before navigating so it doesn't bleed into verification screen
        useAuthStore.getState().clearLoading();

        // Navigate to email verification (backend already sent the code)
        // Only pass email for display; user+token are read from the store by that screen
        navigation.navigate(SCREENS.EMAIL_VERIFICATION, {
          email: sanitizedData.email,
        });
      } catch (error) {
        let errorMessage = 'Registration failed. Please try again.';

        if (error.responseData?.errors) {
          // Laravel-style field validation errors
          const validationErrors = error.responseData.errors;
          const errorFields = Object.keys(validationErrors);
          if (errorFields.length > 0) {
            const newErrors = {};
            errorFields.forEach(field => { newErrors[field] = validationErrors[field][0]; });
            setErrors(newErrors);
            errorMessage = validationErrors[errorFields[0]][0];
          }
        } else if (error.responseData?.detail) {
          // FastAPI-style error — map known messages to specific fields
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

  return (
    <KeyboardAvoidingView
      style={[styles.container, { marginTop: 40 }]}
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
          <Text style={styles.title}>{t('auth.register.title')}</Text>
          <Text style={styles.subtitle}>
            {t('auth.register.subtitle')}
          </Text>
        </View>

        <View style={styles.formContainer}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('auth.register.nameLabel')}</Text>
            <TextInput
              style={[
                styles.input,
                errors.name && touched.name && styles.inputError
              ]}
              placeholder={t('auth.register.namePlaceholder')}
              value={name}
              onChangeText={handleNameChange}
              onBlur={handleNameBlur}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              maxLength={50}
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Full name input field"
              accessibilityHint="Enter your full name here"
            />
            {errors.name && touched.name && (
              <Text style={styles.errorText}>{errors.name}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('auth.register.emailLabel')}</Text>
            <TextInput
              style={[
                styles.input,
                errors.email && touched.email && styles.inputError
              ]}
              placeholder={t('auth.register.emailPlaceholder')}
              value={email}
              onChangeText={handleEmailChange}
              onBlur={handleEmailBlur}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Email input field"
              accessibilityHint="Enter your email address here"
            />
            {errors.email && touched.email && (
              <Text style={styles.errorText}>{errors.email}</Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('auth.register.passwordLabel')}</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={[
                  styles.passwordInput,
                  errors.password && touched.password && styles.inputError
                ]}
                placeholder={t('auth.register.passwordPlaceholder')}
                value={password}
                onChangeText={handlePasswordChange}
                onBlur={handlePasswordBlur}
                secureTextEntry={!showPassword}
                autoComplete="password-new"
                textContentType="newPassword"
                maxLength={100}
                placeholderTextColor={COLORS.text.tertiary}
                accessible={true}
                accessibilityLabel="Password input field"
                accessibilityHint="Create a strong password with at least 8 characters, including uppercase, lowercase, and numbers"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(prev => !prev)}
                accessibilityLabel={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
              >
                <Icon name={showPassword ? 'eye-off' : 'eye'} size={20} color={COLORS.text.tertiary} />
              </TouchableOpacity>
            </View>
            {errors.password && touched.password && (
              <Text style={styles.errorText}>{errors.password}</Text>
            )}
            {!errors.password && touched.password && password && (
              <Text style={styles.helpText}>
                {t('auth.register.passwordStrengthLabel')}{getPasswordStrength(password)}
              </Text>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('auth.register.confirmPasswordLabel')}</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={[
                  styles.passwordInput,
                  errors.confirmPassword && touched.confirmPassword && styles.inputError
                ]}
                placeholder={t('auth.register.confirmPasswordPlaceholder')}
                value={confirmPassword}
                onChangeText={handleConfirmPasswordChange}
                onBlur={handleConfirmPasswordBlur}
                secureTextEntry={!showConfirmPassword}
                autoComplete="password-new"
                textContentType="newPassword"
                maxLength={100}
                placeholderTextColor={COLORS.text.tertiary}
                accessible={true}
                accessibilityLabel="Confirm password input field"
                accessibilityHint="Re-enter your password to confirm"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowConfirmPassword(prev => !prev)}
                accessibilityLabel={showConfirmPassword ? t('auth.register.hideConfirmPassword') : t('auth.register.showConfirmPassword')}
              >
                <Icon name={showConfirmPassword ? 'eye-off' : 'eye'} size={20} color={COLORS.text.tertiary} />
              </TouchableOpacity>
            </View>
            {errors.confirmPassword && touched.confirmPassword && (
              <Text style={styles.errorText}>{errors.confirmPassword}</Text>
            )}
          </View>

          {/* Gender Selection */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>{t('auth.register.genderLabel')}</Text>
            <View style={styles.genderContainer}>
              <TouchableOpacity
                style={[
                  styles.genderOption, 
                  gender === 'male' && styles.selectedGender,
                  errors.gender && touched.gender && styles.inputError
                ]}
                onPress={() => handleGenderChange('male')}
                activeOpacity={0.8}
                accessible={true}
                accessibilityLabel="Male gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'male' }}
              >
                <Text style={[styles.genderText, gender === 'male' && styles.selectedGenderText]}>{t('auth.register.genderMale')}</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.genderOption, 
                  gender === 'female' && styles.selectedGender,
                  errors.gender && touched.gender && styles.inputError
                ]}
                onPress={() => handleGenderChange('female')}
                activeOpacity={0.8}
                accessible={true}
                accessibilityLabel="Female gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'female' }}
              >
                <Text style={[styles.genderText, gender === 'female' && styles.selectedGenderText]}>{t('auth.register.genderFemale')}</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.genderOption, 
                  gender === 'other' && styles.selectedGender,
                  errors.gender && touched.gender && styles.inputError
                ]}
                onPress={() => handleGenderChange('other')}
                activeOpacity={0.8}
                accessible={true}
                accessibilityLabel="Other gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'other' }}
              >
                <Text style={[styles.genderText, gender === 'other' && styles.selectedGenderText]}>{t('auth.register.genderOther')}</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[
                  styles.genderOption, 
                  gender === 'prefer_not_to_say' && styles.selectedGender,
                  errors.gender && touched.gender && styles.inputError
                ]}
                onPress={() => handleGenderChange('prefer_not_to_say')}
                activeOpacity={0.8}
                accessible={true}
                accessibilityLabel="Prefer not to say gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'prefer_not_to_say' }}
              >
                <Text style={[styles.genderText, gender === 'prefer_not_to_say' && styles.selectedGenderText]}>{t('auth.register.genderPreferNot')}</Text>
              </TouchableOpacity>
            </View>
            {errors.gender && touched.gender && (
              <Text style={styles.errorText}>{errors.gender}</Text>
            )}
          </View>

          <TouchableOpacity 
            style={[
              styles.registerButton,
              (!isFormValid() || isLoading) && styles.disabledButton
            ]}
            onPress={handleRegister}
            disabled={!isFormValid() || isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.registerButtonText}>{t('auth.register.registerButton')}</Text>
            )}
          </TouchableOpacity>

          <View style={styles.loginContainer}>
            <Text style={styles.loginText}>{t('auth.register.haveAccount')}</Text>
            <TouchableOpacity onPress={() => navigation.navigate(SCREENS.LOGIN)}>
              <Text style={styles.loginLink}>{t('auth.register.signIn')}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.termsContainer}>
            <View style={styles.termsTextContainer}>
              <Text style={styles.termsText}>{t('auth.register.termsPrefix')}</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate(SCREENS.TERMS_OF_SERVICE)}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('auth.register.termsLink')}
                accessibilityHint="Tap to view Terms of Service"
                style={styles.termsLinkButton}
              >
                <Text style={styles.termsLink}>{t('auth.register.termsLink')}</Text>
              </TouchableOpacity>
              <Text style={styles.termsText}>{t('auth.register.termsAnd')}</Text>
              <TouchableOpacity
                onPress={() => navigation.navigate(SCREENS.PRIVACY_POLICY)}
                accessible={true}
                accessibilityRole="button"
                accessibilityLabel={t('auth.register.privacyLink')}
                accessibilityHint="Tap to view Privacy Policy"
                style={styles.termsLinkButton}
              >
                <Text style={styles.termsLink}>{t('auth.register.privacyLink')}</Text>
              </TouchableOpacity>
            </View>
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
    paddingTop: 60,
    paddingBottom: 100,
    minHeight: '100%',
  },
  header: {
    paddingHorizontal: 24,
    marginBottom: 30,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  formContainer: {
    paddingHorizontal: 24,
  },
  inputGroup: {
    marginBottom: 24,
  },
  label: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  input: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    color: COLORS.text.primary,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  passwordInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: COLORS.text.primary,
    borderWidth: 0,
  },
  eyeButton: {
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  inputError: {
    borderColor: COLORS.error,
    borderWidth: 1.5,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    marginTop: 6,
  },
  helpText: {
    fontSize: 12,
    marginTop: 4,
    marginLeft: 4,
    color: COLORS.text.secondary,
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
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    marginBottom: 8,
    minHeight: 44,
  },
  selectedGender: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  genderText: {
    fontSize: 14,
    color: COLORS.text.primary,
  },
  selectedGenderText: {
    color: COLORS.white,
  },
  registerButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  disabledButton: {
    backgroundColor: COLORS.gray,
    elevation: 0,
  },
  registerButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  loginText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    marginRight: 6,
  },
  loginLink: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.primary,
  },
  termsContainer: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginTop: 8,
    backgroundColor: COLORS.lightGray + '30', // Subtle background to highlight terms
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  termsTextContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
  },
  termsText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    lineHeight: 22,
  },
  termsLinkButton: {
    paddingVertical: 2,
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  termsLink: {
    color: COLORS.primary,
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 22,
    textDecorationLine: 'underline',
  },
});

export default RegisterScreen;