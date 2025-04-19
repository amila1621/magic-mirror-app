// Settings Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  Switch,
  TouchableOpacity,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY, SEMANTIC, SECONDARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { updateProfile } from '../../store/slices/authSlice';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';

/**
 * Settings screen component
 * Allows users to manage various app settings
 */
const SettingsScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { user, isLoading } = useSelector(state => state.auth);
  
  // Extract settings from user object with defaults
  const userSettings = user?.settings || {};
  
  // Local state for settings
  const [notifications, setNotifications] = useState(userSettings.notifications || false);
  const [emailUpdates, setEmailUpdates] = useState(userSettings.emailUpdates || false);
  const [dataUsage, setDataUsage] = useState(userSettings.highQualityImages || true);
  const [darkMode, setDarkMode] = useState(userSettings.darkMode || false);
  const [saveHistory, setSaveHistory] = useState(userSettings.saveHistory !== false);
  
  // Track if settings have changed
  const [hasChanges, setHasChanges] = useState(false);
  
  // Update settings change status when any setting changes
  React.useEffect(() => {
    const currentSettings = {
      notifications,
      emailUpdates,
      highQualityImages: dataUsage,
      darkMode,
      saveHistory
    };
    
    // Check if any setting has changed from original
    const changed = Object.keys(currentSettings).some(key => {
      return currentSettings[key] !== (userSettings[key] === undefined ? 
        (key === 'saveHistory' || key === 'highQualityImages') : userSettings[key]);
    });
    
    setHasChanges(changed);
  }, [notifications, emailUpdates, dataUsage, darkMode, saveHistory, userSettings]);
  
  // Save settings changes
  const saveSettings = () => {
    const updatedSettings = {
      ...userSettings,
      notifications,
      emailUpdates,
      highQualityImages: dataUsage,
      darkMode,
      saveHistory
    };
    
    dispatch(updateProfile({
      settings: updatedSettings
    }));
    
    Alert.alert(
      'Settings Saved',
      'Your preferences have been updated.',
      [{ text: 'OK' }]
    );
    
    setHasChanges(false);
  };
  
  // Reset settings to defaults
  const resetSettings = () => {
    Alert.alert(
      'Reset Settings',
      'Are you sure you want to reset all settings to default values?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Reset', 
          style: 'destructive',
          onPress: () => {
            setNotifications(false);
            setEmailUpdates(false);
            setDataUsage(true);
            setDarkMode(false);
            setSaveHistory(true);
            setHasChanges(true);
          }
        }
      ]
    );
  };
  
  // Setting item component
  const SettingItem = ({ title, description, value, onValueChange }) => (
    <View style={styles.settingItem}>
      <View style={styles.settingTextContainer}>
        <Text style={styles.settingTitle}>{title}</Text>
        {description && (
          <Text style={styles.settingDescription}>{description}</Text>
        )}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: NEUTRAL.LIGHT, true: PRIMARY.LIGHT }}
        thumbColor={value ? PRIMARY.MAIN : NEUTRAL.MEDIUM}
      />
    </View>
  );
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView style={styles.container}>
        {/* Notification settings */}
        <Card style={styles.settingsCard}>
          <Text style={styles.sectionTitle}>Notifications</Text>
          
          <SettingItem
            title="Push Notifications"
            description="Receive notifications about analyses and updates"
            value={notifications}
            onValueChange={(value) => setNotifications(value)}
          />
          
          <SettingItem
            title="Email Updates"
            description="Receive email newsletters and style tips"
            value={emailUpdates}
            onValueChange={(value) => setEmailUpdates(value)}
          />
        </Card>
        
        {/* App preferences */}
        <Card style={styles.settingsCard}>
          <Text style={styles.sectionTitle}>App Preferences</Text>
          
          <SettingItem
            title="High Quality Images"
            description="Use higher quality images (uses more data)"
            value={dataUsage}
            onValueChange={(value) => setDataUsage(value)}
          />
          
          <SettingItem
            title="Dark Mode"
            description="Use dark theme throughout the app"
            value={darkMode}
            onValueChange={(value) => setDarkMode(value)}
          />
          
          <SettingItem
            title="Save History"
            description="Keep a history of your outfit analyses"
            value={saveHistory}
            onValueChange={(value) => setSaveHistory(value)}
          />
        </Card>
        
        {/* Data & Privacy */}
        <Card style={styles.settingsCard}>
          <Text style={styles.sectionTitle}>Data & Privacy</Text>
          
          <TouchableOpacity style={styles.privacyButton}>
            <Text style={styles.privacyButtonText}>Privacy Policy</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.privacyButton}>
            <Text style={styles.privacyButtonText}>Terms of Service</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.privacyButton}>
            <Text style={styles.privacyButtonText}>Delete My Data</Text>
          </TouchableOpacity>
        </Card>
        
        {/* Save & Reset buttons */}
        <View style={styles.actionButtons}>
          <Button
            text="Reset to Defaults"
            variant="outline"
            onPress={resetSettings}
            style={styles.resetButton}
          />
          <Button
            text="Save Changes"
            onPress={saveSettings}
            disabled={!hasChanges || isLoading}
            loading={isLoading}
            style={styles.saveButton}
          />
        </View>
      </ScrollView>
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
  settingsCard: {
    margin: 16,
    marginBottom: 8,
  },
  sectionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 16,
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  settingTextContainer: {
    flex: 1,
    paddingRight: 16,
  },
  settingTitle: {
    ...TEXT_STYLE.BODY_BOLD,
    color: NEUTRAL.DARKEST,
    marginBottom: 2,
  },
  settingDescription: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
  },
  privacyButton: {
    paddingVertical: 12,
  },
  privacyButtonText: {
    ...TEXT_STYLE.BODY,
    color: PRIMARY.MAIN,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    paddingTop: 8,
  },
  resetButton: {
    flex: 1,
    marginRight: 8,
  },
  saveButton: {
    flex: 1,
    marginLeft: 8,
  },
});

export default SettingsScreen;