// Profile Screen for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity,
  Alert,
  Image,
  Switch
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { NEUTRAL, PRIMARY, SECONDARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { logoutUser, updateProfile } from '../../store/slices/authSlice';
import Button from '../../components/common/Button';
import TextInput from '../../components/common/TextInput';
import Card from '../../components/common/Card';

/**
 * Profile screen component
 * Displays user profile information and account settings
 */
const ProfileScreen = ({ navigation }) => {
  // Redux
  const dispatch = useDispatch();
  const { user, isLoading } = useSelector(state => state.auth);
  
  // Check if user is premium
  const isPremium = user?.subscription?.tier === 'PREMIUM';
  
  // Local state for edit mode
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  
  // Toggle notification preferences
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    user?.settings?.notifications || false
  );
  
  // Handle edit profile
  const handleEditToggle = () => {
    if (isEditing) {
      // Save changes
      if (name.trim() !== user.name || email.trim() !== user.email) {
        dispatch(updateProfile({
          name: name.trim(),
          email: email.trim(),
          settings: {
            ...user.settings,
            notifications: notificationsEnabled
          }
        }));
      }
    }
    setIsEditing(!isEditing);
  };
  
  // Handle logout with confirmation
  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Logout', 
          style: 'destructive',
          onPress: () => dispatch(logoutUser())
        }
      ]
    );
  };
  
  // Navigate to subscription screen
  const navigateToSubscription = () => {
    navigation.navigate('Subscription');
  };
  
  // Navigate to settings screen
  const navigateToSettings = () => {
    navigation.navigate('Settings');
  };
  
  // Render subscription section
  const renderSubscriptionSection = () => {
    return (
      <Card style={styles.subscriptionCard}>
        <View style={styles.subscriptionHeader}>
          <Text style={styles.subscriptionTitle}>
            {isPremium ? 'Premium Subscription' : 'Free Plan'}
          </Text>
          <View style={[
            styles.subscriptionBadge, 
            isPremium ? styles.premiumBadge : styles.freeBadge
          ]}>
            <Text style={styles.subscriptionBadgeText}>
              {isPremium ? 'PREMIUM' : 'FREE'}
            </Text>
          </View>
        </View>
        
        <Text style={styles.subscriptionDescription}>
          {isPremium 
            ? 'Unlimited analyses, advanced insights, and ad-free experience.'
            : 'Limited to 1 analysis per day with basic insights.'}
        </Text>
        
        <Button
          text={isPremium ? 'Manage Subscription' : 'Upgrade to Premium'}
          variant={isPremium ? 'outline' : 'premium'}
          onPress={navigateToSubscription}
          style={styles.subscriptionButton}
        />
      </Card>
    );
  };
  
  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView style={styles.container}>
        {/* Profile header */}
        <View style={styles.profileHeader}>
          <View style={styles.profileImageContainer}>
            <Text style={styles.profileImagePlaceholder}>
              {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
            </Text>
          </View>
          
          <View style={styles.profileInfo}>
            {isEditing ? (
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Your name"
                style={styles.editInput}
              />
            ) : (
              <Text style={styles.profileName}>{user?.name}</Text>
            )}
            
            {isEditing ? (
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Your email"
                keyboardType="email-address"
                style={styles.editInput}
              />
            ) : (
              <Text style={styles.profileEmail}>{user?.email}</Text>
            )}
          </View>
          
          <TouchableOpacity 
            style={styles.editButton}
            onPress={handleEditToggle}
          >
            <Text style={styles.editButtonText}>
              {isEditing ? 'Save' : 'Edit'}
            </Text>
          </TouchableOpacity>
        </View>
        
        {/* Subscription section */}
        {renderSubscriptionSection()}
        
        {/* Preferences section */}
        <Card style={styles.preferencesCard}>
          <Text style={styles.sectionTitle}>Preferences</Text>
          
          <View style={styles.preferenceItem}>
            <Text style={styles.preferenceLabel}>
              Push Notifications
            </Text>
            <Switch
              value={notificationsEnabled}
              onValueChange={setNotificationsEnabled}
              trackColor={{ false: NEUTRAL.LIGHT, true: PRIMARY.LIGHT }}
              thumbColor={notificationsEnabled ? PRIMARY.MAIN : NEUTRAL.MEDIUM}
            />
          </View>
          
          <TouchableOpacity
            style={styles.settingsButton}
            onPress={navigateToSettings}
          >
            <Text style={styles.settingsButtonText}>
              More Settings
            </Text>
          </TouchableOpacity>
        </Card>
        
        {/* Account actions */}
        <View style={styles.actionsContainer}>
          <Button
            text="Logout"
            variant="outline"
            onPress={handleLogout}
            style={styles.logoutButton}
          />
        </View>
        
        {/* App info */}
        <View style={styles.appInfoContainer}>
          <Text style={styles.appInfoText}>
            Fashion Insight App v1.0.0
          </Text>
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
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: NEUTRAL.LIGHTER,
  },
  profileImageContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: PRIMARY.MAIN,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  profileImagePlaceholder: {
    ...TEXT_STYLE.HEADLINE,
    color: PRIMARY.CONTRAST,
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    ...TEXT_STYLE.TITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 4,
  },
  profileEmail: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  editButton: {
    padding: 8,
  },
  editButtonText: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
  },
  editInput: {
    marginBottom: 8,
  },
  subscriptionCard: {
    margin: 16,
    marginBottom: 8,
  },
  subscriptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  subscriptionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
  },
  subscriptionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  premiumBadge: {
    backgroundColor: PRIMARY.MAIN,
  },
  freeBadge: {
    backgroundColor: NEUTRAL.DARK,
  },
  subscriptionBadgeText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.LIGHTEST,
    fontWeight: 'bold',
  },
  subscriptionDescription: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    marginBottom: 16,
  },
  subscriptionButton: {
    alignSelf: 'flex-start',
  },
  preferencesCard: {
    margin: 16,
    marginTop: 8,
  },
  sectionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    color: NEUTRAL.DARKEST,
    marginBottom: 16,
  },
  preferenceItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  preferenceLabel: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKER,
  },
  settingsButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  settingsButtonText: {
    ...TEXT_STYLE.BUTTON,
    color: PRIMARY.MAIN,
  },
  actionsContainer: {
    padding: 16,
  },
  logoutButton: {
    marginBottom: 16,
  },
  appInfoContainer: {
    padding: 16,
    alignItems: 'center',
  },
  appInfoText: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.MEDIUM,
  },
});

export default ProfileScreen;