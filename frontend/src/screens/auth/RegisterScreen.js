// Registration Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  ScrollView,
  KeyboardAvoidingView,
  Platform 
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { registerUser, clearError } from '../../store/slices/authSlice';
import { isValidEmail, isValidName, validatePassword } from '../../utils/validators';
import Button from '../../components/common/Button';
import TextInput from '../../components/common/TextInput';

/**
 * Registration screen component
 * Handles new user account creation
 */
const RegisterScreen = ({ navigation }) => {
  // State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  
  // Redux
  const dispatch = useDispatch();
  const { isLoading, error } = useSelector(state => state.auth);
  
  // Clear any errors when component mounts
  React.useEffect(() => {
    dispatch(clearError());
  }, [dispatch]);
  
  // Validate inputs
  const validateInputs = () => {
    let isValid = true;
    
    // Validate name
    if (!name.trim()) {
      setNameError('Name is required');
      isValid = false;
    } else if (!isValidName(name)) {
      setNameError('Please enter a valid name');
      isValid = false;
    } else {
      setNameError('');
    }
    
    // Validate email
    if (!email.trim()) {
      setEmailError('Email is required');
      isValid = false;
    } else if (!isValidEmail(email)) {
      setEmailError('Please enter a valid email');
      isValid = false;
    } else {
      setEmailError('');
    }
    
    // Validate password
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      setPasswordError(passwordValidation.message);
      isValid = false;
    } else {
      setPasswordError('');
    }
    
    return isValid;
  };
  
  // Handle registration button press
  const handleRegister = () => {
    if (validateInputs()) {
      dispatch(registerUser({ name, email, password }));
    }
  };
  
  // Navigate back to login screen
  const navigateToLogin = () => {
    navigation.navigate('Login');
  };
  
  // Render password strength indicators
  const renderPasswordStrength = () => {
    if (!password) return null;
    
    const { checks } = validatePassword(password);
    
    return (
      <View style={styles.passwordStrengthContainer}>
        <Text style={styles.passwordStrengthTitle}>Password must have:</Text>
        <View style={styles.passwordChecks}>
          <Text style={[
            styles.passwordCheck,
            checks.length ? styles.passwordCheckValid : null
          ]}>
            {checks.length ? '✓' : '✗'} At least 8 characters
          </Text>
          <Text style={[
            styles.passwordCheck,
            (checks.uppercase || checks.lowercase) ? styles.passwordCheckValid : null
          ]}>
            {(checks.uppercase || checks.lowercase) ? '✓' : '✗'} Letters
          </Text>
          <Text style={[
            styles.passwordCheck,
            checks.number ? styles.passwordCheckValid : null
          ]}>
            {checks.number ? '✓' : '✗'} At least one number
          </Text>
        </View>
      </View>
    );
  };
  
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView 
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : null}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <ScrollView 
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.headerContainer}>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>
              Join Fashion Insight to get personalized outfit recommendations
            </Text>
          </View>
          
          {/* Registration form */}
          <View style={styles.formContainer}>
            <TextInput
              label="Full Name"
              value={name}
              onChangeText={setName}
              placeholder="Enter your full name"
              autoCapitalize="words"
              error={nameError}
            />
            
            <TextInput
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email"
              keyboardType="email-address"
              autoCapitalize="none"
              error={emailError}
            />
            
            <TextInput
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Create a password"
              secureTextEntry
              error={passwordError}
            />
            
            {renderPasswordStrength()}
            
            {/* Display any API error */}
            {error && (
              <Text style={styles.errorText}>{error}</Text>
            )}
            
            {/* Register button */}
            <Button
              text="Create Account"
              onPress={handleRegister}
              style={styles.registerButton}
              loading={isLoading}
              disabled={isLoading}
            />
            
            {/* Login link */}
            <View style={styles.loginContainer}>
              <Text style={styles.loginText}>
                Already have an account?
              </Text>
              <TouchableOpacity onPress={navigateToLogin}>
                <Text style={styles.loginLink}>Log In</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
  },
  headerContainer: {
    marginTop: 40,
    marginBottom: 32,
  },
  title: {
    ...TEXT_STYLE.HEADLINE,
    color: NEUTRAL.DARKEST,
    marginBottom: 8,
  },
  subtitle: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  formContainer: {
    width: '100%',
  },
  passwordStrengthContainer: {
    marginTop: 8,
    marginBottom: 16,
  },
  passwordStrengthTitle: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    marginBottom: 4,
  },
  passwordChecks: {
    marginLeft: 8,
  },
  passwordCheck: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    marginVertical: 2,
  },
  passwordCheckValid: {
    color: 'green',
  },
  registerButton: {
    marginTop: 24,
  },
  errorText: {
    ...TEXT_STYLE.CAPTION,
    color: 'red',
    textAlign: 'center',
    marginTop: 8,
  },
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
  },
  loginText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  loginLink: {
    ...TEXT_STYLE.BODY_BOLD,
    color: PRIMARY.MAIN,
    marginLeft: 4,
  },
});

export default RegisterScreen;  