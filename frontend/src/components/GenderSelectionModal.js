import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import Modal from '../design-system/components/Modal';
import { COLORS, TYPOGRAPHY, SPACING } from '../design-system/tokens';
import authApi from '../api/authApi';
import { MaleIcon, FemaleIcon, GenderIcon, PrivacyIcon } from '../utils/MaterialIcons';

const GENDER_OPTIONS = [
  { value: 'male', label: 'Male', IconComponent: MaleIcon },
  { value: 'female', label: 'Female', IconComponent: FemaleIcon },
  { value: 'other', label: 'Other', IconComponent: GenderIcon },
  { value: 'prefer_not_to_say', label: 'Prefer not to say', IconComponent: PrivacyIcon },
];

const GenderSelectionModal = ({ 
  visible, 
  onClose, 
  onGenderSelected, 
  userName = 'there' 
}) => {
  const [selectedGender, setSelectedGender] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleGenderSelect = (gender) => {
    setSelectedGender(gender);
  };

  const handleSubmit = async () => {
    if (!selectedGender) {
      Alert.alert('Selection Required', 'Please select your gender to continue.');
      return;
    }

    setLoading(true);
    
    try {
      console.log('🔵 Updating gender:', selectedGender);
      
      const response = await authApi.updateGender(selectedGender);
      
      console.log('🔵 Gender update response:', response);
      
      if (response.success) {
        Alert.alert(
          'Welcome!', 
          'Your profile has been updated. You can now get personalized clothing suggestions!',
          [
            {
              text: 'Continue',
              onPress: () => {
                onGenderSelected(selectedGender);
                onClose();
              }
            }
          ]
        );
      } else {
        throw new Error(response.message || 'Failed to update gender');
      }
    } catch (error) {
      console.error('Gender update error:', error);
      Alert.alert(
        'Update Failed', 
        'Failed to update your gender preference. Please try again.',
        [
          { text: 'Retry', onPress: handleSubmit },
          { text: 'Skip for now', onPress: onClose }
        ]
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = () => {
    Alert.alert(
      'Skip Gender Selection?',
      'You can always set your gender later in your profile settings to get personalized clothing suggestions.',
      [
        { text: 'Set Gender Now', style: 'cancel' },
        { 
          text: 'Skip for Now', 
          onPress: onClose,
          style: 'destructive'
        }
      ]
    );
  };

  return (
    <Modal
      visible={visible}
      onClose={handleSkip}
      size="md"
      position="center"
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Welcome, {userName}! 👋</Text>
          <Text style={styles.subtitle}>
            Help us provide better clothing suggestions by selecting your gender
          </Text>
        </View>

        {/* Gender Options */}
        <View style={styles.optionsContainer}>
          {GENDER_OPTIONS.map((option) => {
            const IconComponent = option.IconComponent;
            return (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.optionButton,
                  selectedGender === option.value && styles.selectedOption
                ]}
                onPress={() => handleGenderSelect(option.value)}
                disabled={loading}
              >
                <View style={styles.optionIconContainer}>
                  <IconComponent 
                    size={24} 
                    color={selectedGender === option.value ? COLORS.primary : COLORS.text.secondary} 
                  />
                </View>
                <Text style={[
                  styles.optionText,
                  selectedGender === option.value && styles.selectedOptionText
                ]}>
                  {option.label}
                </Text>
                {selectedGender === option.value && (
                  <View style={styles.checkmark}>
                    <Text style={styles.checkmarkText}>✓</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionContainer}>
          <TouchableOpacity
            style={[
              styles.continueButton,
              (!selectedGender || loading) && styles.disabledButton
            ]}
            onPress={handleSubmit}
            disabled={!selectedGender || loading}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.continueButtonText}>Continue</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.skipButton}
            onPress={handleSkip}
            disabled={loading}
          >
            <Text style={styles.skipButtonText}>Skip for now</Text>
          </TouchableOpacity>
        </View>

        {/* Footer Note */}
        <Text style={styles.footerNote}>
          💡 This helps us suggest clothing that matches your style preferences
        </Text>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: SPACING.lg,
  },
  header: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  title: {
    fontSize: 24,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
    color: COLORS.primary,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: TYPOGRAPHY.fontWeight.normal,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  optionsContainer: {
    marginBottom: SPACING.xl,
  },
  optionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    backgroundColor: COLORS.gray[100],
    borderRadius: 12,
    borderWidth: 2,
    borderColor: COLORS.gray[200],
    position: 'relative',
  },
  selectedOption: {
    backgroundColor: COLORS.primaryLight,
    borderColor: COLORS.primary,
  },
  optionIconContainer: {
    marginRight: SPACING.md,
    minWidth: 24,
    alignItems: 'center',
  },
  optionText: {
    fontSize: 16,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    color: COLORS.text.primary,
    flex: 1,
  },
  selectedOptionText: {
    color: COLORS.primary,
  },
  checkmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmarkText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
  },
  actionContainer: {
    marginBottom: SPACING.lg,
  },
  continueButton: {
    backgroundColor: COLORS.primary,
    padding: SPACING.lg,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: SPACING.md,
    minHeight: 50,
    justifyContent: 'center',
  },
  disabledButton: {
    backgroundColor: COLORS.gray[300],
  },
  continueButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: TYPOGRAPHY.fontWeight.bold,
  },
  skipButton: {
    padding: SPACING.md,
    alignItems: 'center',
  },
  skipButtonText: {
    color: COLORS.text.secondary,
    fontSize: 14,
    fontWeight: TYPOGRAPHY.fontWeight.medium,
    textDecorationLine: 'underline',
  },
  footerNote: {
    fontSize: 12,
    fontWeight: TYPOGRAPHY.fontWeight.normal,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 16,
  },
});

export default GenderSelectionModal;