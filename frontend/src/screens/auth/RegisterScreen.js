import React, { useState } from 'react';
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
  ActivityIndicator
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { authApi } from '../../api';

const RegisterScreen = ({ navigation }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [gender, setGender] = useState(''); // Add gender state
  const [errors, setErrors] = useState({});
  
  // Use Zustand auth store
  const { 
    isLoading, 
    error,
    registerStart, 
    registerSuccess, 
    registerFailure 
  } = useAuthStore();

  const validate = () => {
    const newErrors = {};
    
    if (!name.trim()) newErrors.name = "Name is required";
    
    if (!email.trim()) {
      newErrors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      newErrors.email = "Email is invalid";
    }
    
    if (!password) {
      newErrors.password = "Password is required";
    } else if (password.length < 6) {
      newErrors.password = "Password must be at least 6 characters";
    }
    
    if (password !== confirmPassword) {
      newErrors.confirmPassword = "Passwords don't match";
    }
    
    // Add gender validation
    if (!gender) {
      newErrors.gender = "Please select a gender option";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleRegister = async () => {
    if (validate()) {
      // Start registration process
      registerStart();
      
      try {
        // Call register API
        await authApi.register({
          name,
          email,
          password,
          password_confirmation: confirmPassword,
          gender // Include gender in registration data
        });
        
        // If we get here, registration was successful (authApi updates the store)
        registerSuccess();
        
        // Navigate to main app after a very short delay to ensure state update completes
        setTimeout(() => {
          navigation.reset({
            index: 0,
            routes: [{ name: "Main" }],
          });
        }, 0);
      } catch (error) {
        // Handle registration errors
        let errorMessage = 'Registration failed. Please try again.';
        
        if (error.responseData && error.responseData.errors) {
          // Laravel validation errors come as an object with field names as keys
          const validationErrors = error.responseData.errors;
          const errorFields = Object.keys(validationErrors);
          
          if (errorFields.length > 0) {
            // Update form errors to show validation issues
            const newErrors = {};
            errorFields.forEach(field => {
              newErrors[field] = validationErrors[field][0];
            });
            setErrors(newErrors);
            
            // Only show one error message in the alert
            errorMessage = validationErrors[errorFields[0]][0];
          }
        } else if (error.responseData && error.responseData.message) {
          errorMessage = error.responseData.message;
        } else if (error.message && error.message.includes('Network')) {
          // Network error handling
          errorMessage = 'Network error. Please check your internet connection and try again.';
        } else if (error.message) {
          // Generic error with message
          errorMessage = error.message;
        }
        
        registerFailure(errorMessage);
        Alert.alert('Registration Failed', errorMessage);
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 50 : 0}
    >
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Create Account</Text>
          <Text style={styles.subtitle}>
            Join Fashion Insight to get personalized outfit recommendations
          </Text>
        </View>

        <View style={styles.formContainer}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={[styles.input, errors.name && styles.inputError]}
              placeholder="Enter your full name"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Full name input field"
              accessibilityHint="Enter your full name here"
            />
            {errors.name && <Text style={styles.errorText}>{errors.name}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={[styles.input, errors.email && styles.inputError]}
              placeholder="Enter your email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Email input field"
              accessibilityHint="Enter your email address here"
            />
            {errors.email && <Text style={styles.errorText}>{errors.email}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={[styles.input, errors.password && styles.inputError]}
              placeholder="Create a password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Password input field"
              accessibilityHint="Create a password with at least 6 characters"
            />
            {errors.password && <Text style={styles.errorText}>{errors.password}</Text>}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Confirm Password</Text>
            <TextInput
              style={[styles.input, errors.confirmPassword && styles.inputError]}
              placeholder="Confirm your password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              placeholderTextColor={COLORS.text.tertiary}
              accessible={true}
              accessibilityLabel="Confirm password input field"
              accessibilityHint="Re-enter your password to confirm"
            />
            {errors.confirmPassword && <Text style={styles.errorText}>{errors.confirmPassword}</Text>}
          </View>

          {/* Gender Selection */}
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Gender</Text>
            <View style={styles.genderContainer}>
              <TouchableOpacity
                style={[styles.genderOption, gender === 'male' && styles.selectedGender]}
                onPress={() => setGender('male')}
                accessible={true}
                accessibilityLabel="Male gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'male' }}
              >
                <Text style={[styles.genderText, gender === 'male' && styles.selectedGenderText]}>Male</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.genderOption, gender === 'female' && styles.selectedGender]}
                onPress={() => setGender('female')}
                accessible={true}
                accessibilityLabel="Female gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'female' }}
              >
                <Text style={[styles.genderText, gender === 'female' && styles.selectedGenderText]}>Female</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.genderOption, gender === 'other' && styles.selectedGender]}
                onPress={() => setGender('other')}
                accessible={true}
                accessibilityLabel="Other gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'other' }}
              >
                <Text style={[styles.genderText, gender === 'other' && styles.selectedGenderText]}>Other</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.genderOption, gender === 'prefer_not_to_say' && styles.selectedGender]}
                onPress={() => setGender('prefer_not_to_say')}
                accessible={true}
                accessibilityLabel="Prefer not to say gender option"
                accessibilityRole="button"
                accessibilityState={{ selected: gender === 'prefer_not_to_say' }}
              >
                <Text style={[styles.genderText, gender === 'prefer_not_to_say' && styles.selectedGenderText]}>Prefer not to say</Text>
              </TouchableOpacity>
            </View>
            {errors.gender && <Text style={styles.errorText}>{errors.gender}</Text>}
          </View>

          <TouchableOpacity 
            style={styles.registerButton}
            onPress={handleRegister}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.registerButtonText}>Create Account</Text>
            )}
          </TouchableOpacity>

          <View style={styles.loginContainer}>
            <Text style={styles.loginText}>Already have an account?</Text>
            <TouchableOpacity onPress={() => navigation.navigate(SCREENS.LOGIN)}>
              <Text style={styles.loginLink}>Log in</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.termsContainer}>
            <Text style={styles.termsText}>
              By creating an account, you agree to our{' '}
              <Text style={styles.termsLink}>Terms of Service</Text> and{' '}
              <Text style={styles.termsLink}>Privacy Policy</Text>
            </Text>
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
    paddingBottom: 40,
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
  inputError: {
    borderColor: COLORS.error,
  },
  errorText: {
    color: COLORS.error,
    fontSize: 14,
    marginTop: 6,
  },
  genderContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  genderOption: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    marginHorizontal: 4,
    marginBottom: 8,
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
  },
  termsText: {
    fontSize: 14,
    color: COLORS.text.tertiary,
    textAlign: 'center',
    lineHeight: 20,
  },
  termsLink: {
    color: COLORS.primary,
    fontWeight: '500',
  },
});

export default RegisterScreen;