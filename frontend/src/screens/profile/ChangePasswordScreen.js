import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { EyeIcon, EyeSlashIcon } from '../../utils/MaterialIcons';
import { authApi } from '../../api';
import { AppHeader } from '../../components/common';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const ChangePasswordScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const validate = () => {
    const newErrors = {};

    if (!currentPassword) {
      newErrors.currentPassword = t('changePassword.errors.incorrectCurrent');
    }

    if (!newPassword) {
      newErrors.newPassword = t('changePassword.errors.tooShort');
    } else if (newPassword.length < 8) {
      newErrors.newPassword = t('changePassword.errors.tooShort');
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = t('changePassword.errors.mismatch');
    } else if (newPassword !== confirmPassword) {
      newErrors.confirmPassword = t('changePassword.errors.mismatch');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChangePassword = async () => {
    if (!validate()) return;

    setIsLoading(true);

    try {
      await authApi.changePassword({
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });

      Alert.alert(
        t('changePassword.success'),
        t('changePassword.success'),
        [
          {
            text: t('common.ok'),
            onPress: () => navigation.goBack(),
          },
        ]
      );
    } catch (error) {
      console.error('Password change error:', error);

      if (error.responseData && error.responseData.errors) {
        const serverErrors = {};

        if (error.responseData.errors.current_password) {
          serverErrors.currentPassword = error.responseData.errors.current_password[0];
        }

        if (error.responseData.errors.password) {
          serverErrors.newPassword = error.responseData.errors.password[0];
        }

        setErrors(serverErrors);
      } else {
        Alert.alert(
          t('common.error'),
          error.message || t('common.retry')
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.15)';
  const isDisabled = isLoading || !currentPassword || !newPassword || !confirmPassword;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        title={t('changePassword.title')}
        onBackPress={() => navigation.goBack()}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[E.bodySmall, { marginBottom: 24, lineHeight: 22 }]}>
            {t('changePassword.subtitle')}
          </Text>

          {/* Current password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('changePassword.currentPassword').toUpperCase()}</Text>
            <View style={[styles.passwordContainer, { borderWidth: StyleSheet.hairlineWidth, borderColor: errors.currentPassword ? '#FF3B30' : hairlineColor, backgroundColor: theme.surface }]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('changePassword.currentPassword')}
                placeholderTextColor={theme.text.secondary}
                secureTextEntry={!showCurrentPassword}
                value={currentPassword}
                onChangeText={(text) => {
                  setCurrentPassword(text);
                  if (errors.currentPassword) {
                    setErrors({ ...errors, currentPassword: null });
                  }
                }}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowCurrentPassword(!showCurrentPassword)}
              >
                {showCurrentPassword ? <EyeIcon /> : <EyeSlashIcon />}
              </TouchableOpacity>
            </View>
            {errors.currentPassword && (
              <Text style={E.inputErrorText}>{errors.currentPassword}</Text>
            )}
          </View>

          {/* New password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('changePassword.newPassword').toUpperCase()}</Text>
            <View style={[styles.passwordContainer, { borderWidth: StyleSheet.hairlineWidth, borderColor: errors.newPassword ? '#FF3B30' : hairlineColor, backgroundColor: theme.surface }]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('changePassword.newPassword')}
                placeholderTextColor={theme.text.secondary}
                secureTextEntry={!showNewPassword}
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  if (errors.newPassword) {
                    setErrors({ ...errors, newPassword: null });
                  }
                }}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowNewPassword(!showNewPassword)}
              >
                {showNewPassword ? <EyeIcon /> : <EyeSlashIcon />}
              </TouchableOpacity>
            </View>
            {errors.newPassword && (
              <Text style={E.inputErrorText}>{errors.newPassword}</Text>
            )}
            <Text style={[E.caption, { marginTop: 4 }]}>
              {t('changePassword.errors.tooShort')}
            </Text>
          </View>

          {/* Confirm password */}
          <View style={E.inputWrap}>
            <Text style={E.inputLabel}>{t('changePassword.confirmPassword').toUpperCase()}</Text>
            <View style={[styles.passwordContainer, { borderWidth: StyleSheet.hairlineWidth, borderColor: errors.confirmPassword ? '#FF3B30' : hairlineColor, backgroundColor: theme.surface }]}>
              <TextInput
                style={[styles.passwordInput, { color: theme.text.primary }]}
                placeholder={t('changePassword.confirmPassword')}
                placeholderTextColor={theme.text.secondary}
                secureTextEntry={!showConfirmPassword}
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (errors.confirmPassword) {
                    setErrors({ ...errors, confirmPassword: null });
                  }
                }}
                autoCapitalize="none"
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

          <TouchableOpacity
            style={[
              E.btnFilled,
              E.btnFullWidth,
              { marginTop: 20 },
              isDisabled && { opacity: 0.4 },
            ]}
            onPress={handleChangePassword}
            disabled={isDisabled}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={theme.white} />
            ) : (
              <Text style={[E.btnText, { textTransform: 'uppercase' }]}>
                {t('changePassword.saveButton')}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  content: {
    padding: 20,
    paddingBottom: 40,
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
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
});

export default ChangePasswordScreen;
