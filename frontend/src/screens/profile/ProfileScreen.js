import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Switch,
  SafeAreaView,
  Alert
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { authApi, userApi } from '../../api';
import { 
  BackIcon, 
  LogoutIcon,
  HistoryIcon,
  LookbookIcon,
  SettingsIcon,
  IDIcon
} from '../../utils/MaterialIcons';
import { AppHeader } from '../../components';

const ProfileScreen = () => {
  const navigation = useNavigation();
  const { user: authUser, logout, updateUser } = useAuthStore();
  
  // Initialize local state with auth user data or fallback to default values
  const [user, setUser] = useState({
    name: authUser?.name || '',
    email: authUser?.email || '',
    profileImage: authUser?.profileImage || null,
    subscription: authUser?.subscription || 'free',
    stylePreferences: authUser?.stylePreferences || {},
    notifications: authUser?.notifications !== undefined ? authUser.notifications : true,
    darkMode: authUser?.darkMode !== undefined ? authUser.darkMode : false,
    // Add activity metrics with default values
    analyzedOutfitsCount: authUser?.analyzedOutfitsCount || 0,
    savedOutfitsCount: authUser?.savedOutfitsCount || 0
  });

  // Fetch user profile from backend
  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        // Also fetch user activity stats
        const profileData = await userApi.getProfile();
        const userData = profileData.data || profileData;
        
        // Map subscription_type to subscription for frontend compatibility
        const mappedUserData = {
          ...userData,
          subscription: userData.subscription_type || userData.subscription || 'free'
        };
        
        // Ensure we update all user fields including activity data
        setUser(prevUser => ({
          ...prevUser,
          ...mappedUserData,
        }));
        updateUser(mappedUserData);
        
        // Fetch fashion activity stats if not included in profile data
        if (!userData.analyzedOutfitsCount || !userData.savedOutfitsCount) {
          try {
            const activityData = await userApi.getUserActivity();
            const activityStats = activityData.data || activityData;
            
            setUser(prevUser => ({
              ...prevUser,
              analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
              savedOutfitsCount: activityStats.savedOutfitsCount || 0
            }));
            
            updateUser({
              analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
              savedOutfitsCount: activityStats.savedOutfitsCount || 0
            });
          } catch (activityError) {
            console.error('Error fetching activity data:', activityError);
          }
        }
      } catch (error) {
        console.error('Error fetching user profile:', error);
      }
    };

    // Always fetch fresh data when the component mounts if user is authenticated
    if (authUser?.id) {
      fetchUserProfile();
    }
  }, [authUser?.id]);

  // Fetch user activity data each time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      const fetchUserActivity = async () => {
        try {
          // Check if user is authenticated
          if (!authUser?.id) return;
          
          const activityData = await userApi.getUserActivity();
          const activityStats = activityData.data || activityData;
          
          // Update local state and global state
          setUser(prevUser => ({
            ...prevUser,
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0
          }));
          
          updateUser({
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0
          });
        } catch (error) {
          console.error('Error fetching user activity:', error);
        }
      };
      
      fetchUserActivity();
    }, [authUser?.id, updateUser])
  );

  // Toggle switch handler
  const toggleSwitch = async (setting) => {
    const newValue = !user[setting];
    const newUserData = {
      ...user,
      [setting]: newValue
    };
    
    // Update local state first for responsive UI
    setUser(newUserData);
    
    // Update in Zustand store
    updateUser({ [setting]: newValue });
    
    // Persist to backend
    try {
      // Use the updateProfile API to save the setting
      await userApi.updateProfile({ [setting]: newValue });
    } catch (error) {
      // On error, revert the local state and show alert
      console.error(`Error updating ${setting}:`, error);
      setUser(prevUser => ({
        ...prevUser,
        [setting]: !newValue
      }));
      updateUser({ [setting]: !newValue });
      Alert.alert('Settings Update Failed', `Failed to update ${setting}. Please try again later.`);
    }
  };

  // Toggle style preference
  const toggleStylePreference = (style) => {
    const newStylePreferences = {
      ...user.stylePreferences,
      [style]: !user.stylePreferences[style]
    };
    
    setUser(prevUser => ({
      ...prevUser,
      stylePreferences: newStylePreferences
    }));
    
    // Update in Zustand store
    updateUser({ stylePreferences: newStylePreferences });
  };
  
  // Handle logout
  const handleLogout = () => {
    Alert.alert(
      "Logout",
      "Are you sure you want to logout?",
      [
        {
          text: "Cancel",
          style: "cancel"
        },
        {
          text: "Logout",
          onPress: async () => {
            try {
              // First call the API to logout
              const response = await authApi.logout();
              
              // Then update the auth state
              logout();
              
              // RootNavigator will automatically handle navigation to Auth stack
              console.log('🔵 Logout successful, RootNavigator will handle navigation automatically');
            } catch (error) {
              console.error('Logout error:', error);
              
              // Even if API call fails, still logout locally
              logout();
              // RootNavigator will automatically handle navigation to Auth stack
              console.log('🔵 Logout (after error) successful, RootNavigator will handle navigation automatically');
            }
          }
        }
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <AppHeader
        title="Profile"
        onBackPress={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={styles.content}>
        {/* Profile Header */}
        <View style={styles.profileHeader}>
          <View style={styles.profileImageContainer}>
            {user.profileImage ? (
              <Image source={{ uri: user.profileImage }} style={styles.profileImage} />
            ) : (
              <View style={styles.profileImagePlaceholder}>
                <Text style={styles.profileInitials}>
                  {user.name.split(' ').map(n => n[0]).join('')}
                </Text>
              </View>
            )}
            <TouchableOpacity style={styles.editImageButton}>
              <Text style={styles.editImageButtonText}>Edit</Text>
            </TouchableOpacity>
          </View>
          
          <Text style={styles.userName}>{user.name}</Text>
          <Text style={styles.userEmail}>{user.email}</Text>
          
          <View style={[
            styles.subscriptionBadge, 
            { backgroundColor: user.subscription === 'premium' ? '#FFD700' : COLORS.lightGray }
          ]}>
            <Text style={[
              styles.subscriptionText,
              { color: user.subscription === 'premium' ? '#000' : COLORS.text.secondary }
            ]}>
              {user.subscription === 'premium' ? 'Premium User' : 'Free User'}
            </Text>
          </View>
          
          {user.subscription !== 'premium' && (
            <TouchableOpacity 
              style={styles.upgradeButton}
              onPress={() => navigation.navigate(SCREENS.SUBSCRIPTION)}
            >
              <Text style={styles.upgradeButtonText}>Upgrade to Premium</Text>
            </TouchableOpacity>
          )}
        </View>
        
        {/* Usage Stats Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your Fashion Activity</Text>
          
          <View style={styles.statsContainer}>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{user.analyzedOutfitsCount}</Text>
              <Text style={styles.statLabel}>Analyzed Outfits</Text>
            </View>
            
            <View style={styles.statDivider} />
            
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{user.savedOutfitsCount}</Text>
              <Text style={styles.statLabel}>Saved Looks</Text>
            </View>
          </View>
          
          <View style={styles.buttonRow}>
            <TouchableOpacity 
              style={styles.historyButton}
              onPress={() => navigation.navigate(SCREENS.HISTORY)}
            >
              <HistoryIcon size={18} color={COLORS.primary} style={styles.buttonIcon} />
              <Text style={styles.historyButtonText}>View History</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.lookbookButton}
              onPress={() => navigation.navigate(SCREENS.LOOKBOOK)}
            >
              <LookbookIcon size={18} color={COLORS.primary} style={styles.buttonIcon} />
              <Text style={styles.lookbookButtonText}>My Lookbook</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Style Preferences Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Preferences</Text>
          <Text style={styles.sectionSubtitle}>
            Select the styles you prefer to improve your recommendations
          </Text>
          
          <View style={styles.stylePreferences}>
            {Object.entries(user.stylePreferences).map(([style, isSelected]) => (
              <TouchableOpacity
                key={style}
                style={[
                  styles.stylePreferenceButton,
                  isSelected && styles.stylePreferenceSelected
                ]}
                onPress={() => toggleStylePreference(style)}
              >
                <Text
                  style={[
                    styles.stylePreferenceText,
                    isSelected && styles.stylePreferenceTextSelected
                  ]}
                >
                  {style.charAt(0).toUpperCase() + style.slice(1)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
        
        {/* Settings Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Settings</Text>
          
          <View style={styles.settingItem}>
            <Text style={styles.settingLabel}>Push Notifications</Text>
            <Switch
              trackColor={{ false: COLORS.lightGray, true: COLORS.primary }}
              thumbColor={COLORS.white}
              ios_backgroundColor={COLORS.lightGray}
              onValueChange={() => toggleSwitch('notifications')}
              value={user.notifications}
            />
          </View>
          
          <View style={styles.settingItem}>
            <Text style={styles.settingLabel}>Dark Mode</Text>
            <Switch
              trackColor={{ false: COLORS.lightGray, true: COLORS.primary }}
              thumbColor={COLORS.white}
              ios_backgroundColor={COLORS.lightGray}
              onValueChange={() => toggleSwitch('darkMode')}
              value={user.darkMode}
            />
          </View>
          
          <TouchableOpacity 
            style={styles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.CHANGE_PASSWORD)}
          >
            <Text style={styles.settingButtonText}>Change Password</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.PRIVACY_POLICY)}
          >
            <Text style={styles.settingButtonText}>Privacy Policy</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.TERMS_OF_SERVICE)}
          >
            <Text style={styles.settingButtonText}>Terms of Service</Text>
          </TouchableOpacity>
        </View>
        
        {/* Logout Button */}
        <TouchableOpacity 
          style={styles.logoutButton}
          onPress={handleLogout}
        >
          <LogoutIcon size={20} color={COLORS.white} style={styles.logoutIcon} />
          <Text style={styles.logoutButtonText}>Log Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primary,
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  backButtonText: {
    fontSize: 24,
    color: COLORS.white,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  content: {
    padding: 20,
  },
  profileHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  profileImageContainer: {
    position: 'relative',
    marginBottom: 16,
  },
  profileImage: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  profileImagePlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInitials: {
    fontSize: 36,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  editImageButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: COLORS.white,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: '0px 2px 2px rgba(0, 0, 0, 0.1)',
    elevation: 2,
  },
  editImageButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 12,
  },
  subscriptionBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 16,
  },
  subscriptionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  upgradeButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  upgradeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.white,
  },
  section: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 16,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 32,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  statDivider: {
    width: 1,
    backgroundColor: COLORS.lightGray,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  historyButton: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
    borderRadius: 8,
    alignItems: 'center',
    marginRight: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  historyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  lookbookButton: {
    flex: 1,
    paddingVertical: 12,
    backgroundColor: COLORS.white,
    borderRadius: 8,
    alignItems: 'center',
    marginLeft: 8,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  lookbookButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  stylePreferences: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  stylePreferenceButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    margin: 4,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  stylePreferenceSelected: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  stylePreferenceText: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
  stylePreferenceTextSelected: {
    color: COLORS.white,
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  settingLabel: {
    fontSize: 16,
    color: COLORS.text.primary,
  },
  settingButton: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  settingButtonText: {
    fontSize: 16,
    color: COLORS.text.primary,
  },
  logoutButton: {
    marginTop: 12,
    marginBottom: 32,
    paddingVertical: 16,
    backgroundColor: '#FF3B30',
    borderRadius: 8,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
  },
  logoutIcon: {
    marginRight: 8,
  },
  logoutButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
});

export default ProfileScreen;