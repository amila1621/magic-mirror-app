// Payment Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  Alert,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator 
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY, SEMANTIC } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { SUBSCRIPTION_PLANS } from '../../constants/config';
import { updateSubscription } from '../../store/slices/authSlice';
import { formatCurrency } from '../../utils/formatters';
import Button from '../../components/common/Button';
import TextInput from '../../components/common/TextInput';
import Card from '../../components/common/Card';

/**
 * Payment screen component
 * Handles premium subscription payment processing
 */
const PaymentScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { isLoading } = useSelector(state => state.auth);
  
  // Payment form state
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [processing, setProcessing] = useState(false);
  
  // Form validation errors
  const [cardNumberError, setCardNumberError] = useState('');
  const [cardNameError, setCardNameError] = useState('');
  const [expiryError, setExpiryError] = useState('');
  const [cvvError, setCvvError] = useState('');
  
  // Format card number with spaces
  const formatCardNumber = (value) => {
    // Remove all non-digit characters
    const digits = value.replace(/\D/g, '');
    
    // Add space after every 4 digits
    let formatted = '';
    for (let i = 0; i < digits.length; i++) {
      if (i > 0 && i % 4 === 0) {
        formatted += ' ';
      }
      formatted += digits[i];
    }
    
    return formatted.slice(0, 19); // Limit to 16 digits + 3 spaces
  };
  
  // Format expiry date (MM/YY)
  const formatExpiry = (value) => {
    // Remove all non-digit characters
    const digits = value.replace(/\D/g, '');
    
    // Add slash after month
    if (digits.length > 2) {
      return `${digits.slice(0, 2)}/${digits.slice(2, 4)}`;
    }
    
    return digits;
  };
  
  // Handle card number input
  const handleCardNumberChange = (value) => {
    const formatted = formatCardNumber(value);
    setCardNumber(formatted);
    
    // Validate
    if (formatted.replace(/\s/g, '').length < 16) {
      setCardNumberError('Card number must be 16 digits');
    } else {
      setCardNumberError('');
    }
  };
  
  // Handle card name input
  const handleCardNameChange = (value) => {
    setCardName(value);
    
    // Validate
    if (!value.trim()) {
      setCardNameError('Name is required');
    } else {
      setCardNameError('');
    }
  };
  
  // Handle expiry input
  const handleExpiryChange = (value) => {
    const formatted = formatExpiry(value);
    setExpiry(formatted);
    
    // Validate
    if (formatted.length < 5) {
      setExpiryError('Enter a valid expiry date');
    } else {
      // Check if date is in the future
      const [month, year] = formatted.split('/').map(n => parseInt(n, 10));
      const now = new Date();
      const currentYear = now.getFullYear() % 100; // Get last 2 digits
      const currentMonth = now.getMonth() + 1; // 1-12
      
      if (
        year < currentYear || 
        (year === currentYear && month < currentMonth)
      ) {
        setExpiryError('Card has expired');
      } else {
        setExpiryError('');
      }
    }
  };
  
  // Handle CVV input
  const handleCvvChange = (value) => {
    // Only allow digits
    const digits = value.replace(/\D/g, '');
    setCvv(digits.slice(0, 3));
    
    // Validate
    if (digits.length < 3) {
      setCvvError('CVV must be 3 digits');
    } else {
      setCvvError('');
    }
  };
  
  // Validate the entire form
  const validateForm = () => {
    let isValid = true;
    
    // Validate card number
    if (!cardNumber || cardNumber.replace(/\s/g, '').length < 16) {
      setCardNumberError('Card number must be 16 digits');
      isValid = false;
    }
    
    // Validate card name
    if (!cardName.trim()) {
      setCardNameError('Name is required');
      isValid = false;
    }
    
    // Validate expiry
    if (!expiry || expiry.length < 5) {
      setExpiryError('Enter a valid expiry date');
      isValid = false;
    }
    
    // Validate CVV
    if (!cvv || cvv.length < 3) {
      setCvvError('CVV must be 3 digits');
      isValid = false;
    }
    
    return isValid;
  };
  
  // Handle payment submission
  const handlePayment = async () => {
    // Validate form
    if (!validateForm()) {
      return;
    }
    
    // Show processing state
    setProcessing(true);
    
    try {
      // In a real app, this would call a payment gateway API
      // Simulate API call with timeout
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Update subscription in Redux
      const now = new Date();
      const expiryDate = new Date(now);
      expiryDate.setMonth(expiryDate.getMonth() + 1); // One month subscription
      
      dispatch(updateSubscription({
        tier: 'PREMIUM',
        status: 'active',
        startDate: now.toISOString(),
        expiresAt: expiryDate.toISOString(),
        paymentMethod: {
          type: 'card',
          last4: cardNumber.slice(-4),
        }
      }));
      
      // Show success message
      Alert.alert(
        'Payment Successful',
        'Thank you for upgrading to Premium! Your subscription is now active.',
        [
          { 
            text: 'OK', 
            onPress: () => {
              // Navigate back to profile after successful payment
              navigation.navigate('Profile');
            }
          }
        ]
      );
    } catch (error) {
      // Show error message
      Alert.alert(
        'Payment Failed',
        'There was an error processing your payment. Please try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setProcessing(false);
    }
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <KeyboardAvoidingView 
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : null}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
      >
        <ScrollView 
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Summary card */}
          <Card style={styles.summaryCard}>
            <Text style={styles.summaryTitle}>Premium Subscription</Text>
            <Text style={styles.summaryPrice}>
              {formatCurrency(SUBSCRIPTION_PLANS.PREMIUM.price)}
              <Text style={styles.summaryPeriod}> / month</Text>
            </Text>
            <Text style={styles.summaryDescription}>
              Unlimited analyses, advanced insights, and ad-free experience
            </Text>
          </Card>
          
          {/* Payment form */}
          <Card style={styles.paymentCard}>
            <Text style={styles.formTitle}>Payment Details</Text>
            
            <TextInput
              label="Card Number"
              value={cardNumber}
              onChangeText={handleCardNumberChange}
              placeholder="1234 5678 9012 3456"
              keyboardType="number-pad"
              error={cardNumberError}
            />
            
            <TextInput
              label="Cardholder Name"
              value={cardName}
              onChangeText={handleCardNameChange}
              placeholder="John Doe"
              error={cardNameError}
            />
            
            <View style={styles.formRow}>
              <View style={styles.formColumn}>
                <TextInput
                  label="Expiry Date"
                  value={expiry}
                  onChangeText={handleExpiryChange}
                  placeholder="MM/YY"
                  keyboardType="number-pad"
                  error={expiryError}
                />
              </View>
              
              <View style={styles.formColumn}>
                <TextInput
                  label="CVV"
                  value={cvv}
                  onChangeText={handleCvvChange}
                  placeholder="123"
                  keyboardType="number-pad"
                  error={cvvError}
                />
              </View>
            </View>
          </Card>
          
          {/* Action buttons */}
          <View style={styles.actionButtons}>
            <Button
              text="Cancel"
              variant="outline"
              onPress={() => navigation.goBack()}
              style={styles.cancelButton}
              disabled={processing || isLoading}
            />
            <Button
              text={processing ? 'Processing...' : 'Confirm Payment'}
              onPress={handlePayment}
              style={styles.payButton}
              loading={processing || isLoading}
              disabled={processing || isLoading}
            />
          </View>
          
          {/* Terms and information */}
          <View style={styles.termsContainer}>
            <Text style={styles.termsText}>
              Your subscription will automatically renew each month. You can cancel anytime from your profile.
            </Text>
            <Text style={styles.secureText}>
              🔒 Secure payment processing
            </Text>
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
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  summaryCard: {
    marginBottom: 16,
    backgroundColor: withOpacity(PRIMARY.LIGHT, 0.1),
  },
  summaryTitle: {
    ...TEXT_STYLE.TITLE,
    fontSize: 20,
    color: NEUTRAL.DARKEST,
    marginBottom: 8,
  },
  summaryPrice: {
    ...TEXT_STYLE.TITLE,
    color: PRIMARY.MAIN,
    fontSize: 24,
    marginBottom: 8,
  },
  summaryPeriod: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    fontSize: 16,
  },
  summaryDescription: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  paymentCard: {
    marginBottom: 16,
  },
  formTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 16,
  },
  formRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  formColumn: {
    width: '48%',
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  cancelButton: {
    flex: 1,
    marginRight: 8,
  },
  payButton: {
    flex: 2,
    marginLeft: 8,
  },
  termsContainer: {
    alignItems: 'center',
  },
  termsText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    marginBottom: 8,
  },
  secureText: {
    ...TEXT_STYLE.CAPTION,
    color: SEMANTIC.SUCCESS,
    textAlign: 'center',
  },
});

export default PaymentScreen;