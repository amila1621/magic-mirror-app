// Login Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity, 
  Image, 
  ScrollView,
  KeyboardAvoidingView,
  Platform 
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { loginUser, clearError } from '../../store/slices/authSlice';
import { isValidEmail } from '../../utils/validators';
import Button from '../../components/common/Button';
import TextInput from '../../components/common/TextInput';
import Loading from '../../components/common/Loading';
import ScreenIdentifier from '../../components/common/ScreenIdentifier';

/**
 * Login screen component
 * Handles user authentication via email and password
 */
const LoginScreen = ({ navigation }) => {
  // State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    if (!password) {
      setPasswordError('Password is required');
      isValid = false;
    } else {
      setPasswordError('');
    }
    
    return isValid;
  };
  
  // Handle login button press
  const handleLogin = () => {
    if (validateInputs()) {
      dispatch(loginUser({ email, password }));
    }
  };
  
  // Navigate to registration screen
  const navigateToRegister = () => {
    navigation.navigate('Register');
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
          {/* App logo and title */}
          <View style={styles.headerContainer}>
            <View style={styles.logoContainer}>
              <Text style={styles.logoText}>FI</Text>
            </View>
            <Text style={styles.title}>Fashion Insight</Text>
            <Text style={styles.subtitle}>
              AI-powered fashion analysis and recommendations
            </Text>
          </View>
          
          {/* Login form */}
          <View style={styles.formContainer}>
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
              placeholder="Enter your password"
              secureTextEntry
              error={passwordError}
            />
            
            {/* Display any API error */}
            {error && (
              <Text style={styles.errorText}>{error}</Text>
            )}
            
            {/* Login button */}
            <Button
              text="Log In"
              onPress={handleLogin}
              style={styles.loginButton}
              loading={isLoading}
              disabled={isLoading}
            />
            
            {/* Registration link */}
            <View style={styles.registerContainer}>
              <Text style={styles.registerText}>
                Don't have an account?
              </Text>
              <TouchableOpacity onPress={navigateToRegister}>
                <Text style={styles.registerLink}>Sign Up</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
        
        {/* Screen identifier */}
        <ScreenIdentifier screenName="Login Screen" />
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
    justifyContent: 'center',
  },
  headerContainer: {
    alignItems: 'center',
    marginBottom: 40,
  },
  logoContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: PRIMARY.MAIN,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  logoText: {
    ...TEXT_STYLE.HEADLINE,
    color: PRIMARY.CONTRAST,
  },
  title: {
    ...TEXT_STYLE.HEADLINE,
    color: NEUTRAL.DARKEST,
    marginBottom: 8,
  },
  subtitle: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
  },
  formContainer: {
    width: '100%',
  },
  loginButton: {
    marginTop: 24,
  },
  errorText: {
    ...TEXT_STYLE.CAPTION,
    color: 'red',
    textAlign: 'center',
    marginTop: 8,
  },
  registerContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 24,
  },
  registerText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  registerLink: {
    ...TEXT_STYLE.BODY_BOLD,
    color: PRIMARY.MAIN,
    marginLeft: 4,
  },
});

export default LoginScreen;