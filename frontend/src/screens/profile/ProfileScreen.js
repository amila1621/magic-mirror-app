import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Switch,
  SafeAreaView,
  Alert,
  ActivityIndicator,
  Linking,
  Modal,
  FlatList,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SCREENS } from '../../constants/routes';
import { LIGHT_THEME } from '../../constants/colors';
import { useTheme } from '../../utils/ThemeContext';
import { useAuthStore } from '../../store/zustand';
import useQuotaStore, { FEATURE_TYPES } from '../../store/zustand/quotaStore';
import { authApi, userApi } from '../../api';
import subscriptionApi from '../../api/subscriptionApi';
import notificationService from '../../services/notificationService';
import {
  LogoutIcon,
} from '../../utils/MaterialIcons';
import { AppHeader } from '../../components';
import LanguagePicker from '../../components/LanguagePicker';
import StyleLevelBadge from '../../components/common/StyleLevelBadge';

// better-icons suggestions (mdi collection) mapped to MaterialCommunityIcons
const FEATURE_ICONS = {
  quick_score:        { name: 'flash',                    color: '#FF8370' },
  detailed_analysis:  { name: 'clipboard-text-outline',   color: '#C64B8C' },
  style_search:       { name: 'image-search-outline',     color: '#006D77' },
  virtual_tryon:      { name: 'hanger',                   color: '#C64B8C' },
};

const AVATAR_EMOJIS = [
  '👗','👔','👠','👟','👒','🧥','👜','💍','🕶️','🧣',
  '👘','🥻','🩱','🩲','🩳','👙','🧤','🧦','👝','🎩',
  '🪭','💄','💅','🪮','✨','🌟','🔥','🌸','🦋','🐆',
  '🎀','🪷','🌺','💎','🪩','🛍️','👑','🩰','🥿','🧢',
];

const STYLE_OPTIONS = [
  'casual', 'formal', 'minimalist', 'bohemian', 'streetwear',
  'athletic', 'preppy', 'vintage', 'business', 'romantic', 'edgy', 'classic',
];

const styleListToBoolMap = (preferredStyles) => {
  const list = Array.isArray(preferredStyles) ? preferredStyles : [];
  return STYLE_OPTIONS.reduce((acc, style) => {
    acc[style] = list.includes(style);
    return acc;
  }, {});
};

const boolMapToStyleList = (styleMap) =>
  Object.entries(styleMap).filter(([, v]) => v).map(([k]) => k);

const ProfileScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { user: authUser, logout, updateUser } = useAuthStore();
  const { theme, isDarkMode, toggleTheme } = useTheme();
  const { quotas, getRemainingQuota, requiresUpgrade, getTimeUntilReset, refreshQuotas } = useQuotaStore();
  
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [avatarEmoji, setAvatarEmoji] = useState(authUser?.avatarEmoji || null);
  const [averageScore, setAverageScore] = useState(0);

  const handleSelectEmoji = (emoji) => {
    setAvatarEmoji(emoji);
    updateUser({ avatarEmoji: emoji });
    setShowEmojiPicker(false);
  };

  // Initialize local state with auth user data or fallback to default values
  const [user, setUser] = useState({
    name: authUser?.name || '',
    email: authUser?.email || '',
    profileImage: authUser?.profileImage || null,
    subscription: authUser?.subscription || 'free',
    notifications: authUser?.notifications !== undefined ? authUser.notifications : true,
    analyzedOutfitsCount: authUser?.analyzedOutfitsCount || 0,
    savedOutfitsCount: authUser?.savedOutfitsCount || 0,
    totalCombinations: 0,
    analysisCountThisMonth: 0,
  });

  const [stylePreferences, setStylePreferences] = useState(styleListToBoolMap([]));
  const [stylePrefsLoading, setStylePrefsLoading] = useState(false);
  const [stylePrefsSaving, setStylePrefsSaving] = useState(false);

  // Debounce ref for toggle switches — prevents rapid API spam
  const toggleDebounceRef = useRef({});

  // Fetch user profile from backend
  useEffect(() => {
    const fetchUserProfile = async () => {
      try {
        // Also fetch user activity stats
        const profileData = await userApi.getProfile();
        const userData = profileData.data || profileData;
        
        // Always derive subscription from is_premium flag returned by the API
        const mappedUserData = {
          ...userData,
          subscription: userData.is_premium ? 'premium' : 'free',
        };
        
        // Ensure we update all user fields including activity data
        setUser(prevUser => ({
          ...prevUser,
          ...mappedUserData,
        }));
        updateUser(mappedUserData);

        // Fetch fashion activity stats and user stats in parallel
        try {
          const [activityData, statsData] = await Promise.all([
            userApi.getUserActivity(),
            userApi.getUserStats(),
          ]);
          const activityStats = activityData.data || activityData;
          const stats = statsData.data || statsData;
          setAverageScore(stats.average_score || 0);

          setUser(prevUser => ({
            ...prevUser,
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0,
            totalCombinations: stats.total_combinations || 0,
            analysisCountThisMonth: stats.analysis_count_this_month || 0,
          }));

          updateUser({
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0,
          });
        } catch (activityError) {
          console.error('Error fetching activity data:', activityError);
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

  const fetchStylePreferences = useCallback(async () => {
    if (!authUser?.id) return;
    setStylePrefsLoading(true);
    try {
      const response = await userApi.getStylePreferences();
      const data = response?.data || response;
      const boolMap = styleListToBoolMap(data?.preferred_styles);
      setStylePreferences(boolMap);
      updateUser({
        stylePreferences: boolMap,
        favoriteColors: Array.isArray(data?.favorite_colors) ? data.favorite_colors : [],
        commonOccasions: Array.isArray(data?.common_occasions) ? data.common_occasions : [],
      });
    } catch (error) {
      if (error?.status === 404 || error?.response?.status === 404) {
        setStylePreferences(styleListToBoolMap([]));
      } else {
        console.error('Error fetching style preferences:', error);
      }
    } finally {
      setStylePrefsLoading(false);
    }
  }, [authUser?.id, updateUser]);

  useEffect(() => {
    fetchStylePreferences();
  }, [authUser?.id]);

  // Fetch user activity data each time the screen comes into focus
  useFocusEffect(
    useCallback(() => {
      const fetchUserActivity = async () => {
        try {
          if (!authUser?.id) return;

          // Refresh subscription status from backend so premium badge reflects
          // any purchases made since this screen was first mounted.
          const profileData = await userApi.getProfile();
          const profilePayload = profileData.data || profileData;
          const freshSubscription = profilePayload.is_premium ? 'premium' : 'free';
          setUser(prevUser => ({
            ...prevUser,
            subscription: freshSubscription,
          }));
          updateUser({ ...profilePayload, subscription: freshSubscription });

          const [activityData, statsData] = await Promise.all([
            userApi.getUserActivity(),
            userApi.getUserStats(),
          ]);
          const activityStats = activityData.data || activityData;
          const stats = statsData.data || statsData;

          setUser(prevUser => ({
            ...prevUser,
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0,
            totalCombinations: stats.total_combinations || 0,
            analysisCountThisMonth: stats.analysis_count_this_month || 0,
          }));

          updateUser({
            analyzedOutfitsCount: activityStats.analyzedOutfitsCount || 0,
            savedOutfitsCount: activityStats.savedOutfitsCount || 0,
          });
        } catch (error) {
          console.error('Error fetching user activity:', error);
        }
      };

      fetchUserActivity();
      fetchStylePreferences();
      refreshQuotas();
    }, [authUser?.id, fetchStylePreferences, refreshQuotas])
  );

  // Toggle switch handler with notification service integration
  // Debounced: ignores rapid taps within 500ms per setting
  const toggleSwitch = (setting) => {
    if (toggleDebounceRef.current[setting]) {
      clearTimeout(toggleDebounceRef.current[setting]);
    }
    toggleDebounceRef.current[setting] = setTimeout(() => {
      _applyToggle(setting);
    }, 500);
  };

  const _applyToggle = async (setting) => {
    const newValue = !user[setting];
    const newUserData = {
      ...user,
      [setting]: newValue
    };
    
    // Update local state first for responsive UI
    setUser(newUserData);
    
    // Update in Zustand store
    updateUser({ [setting]: newValue });
    
    // Handle notifications setting with push notification service
    if (setting === 'notifications') {
      try {
        if (newValue) {
          // Enable notifications
          const success = await notificationService.enableNotifications();
          
          if (!success) {
            // If notification service fails, revert the setting
            setUser(prevUser => ({
              ...prevUser,
              [setting]: false
            }));
            updateUser({ [setting]: false });
            Alert.alert(
              'Notification Setup Failed', 
              'Unable to enable push notifications. Please check your device settings and try again.'
            );
            return;
          }
          
          // Show success message
          Alert.alert(
            'Notifications Enabled', 
            'You will now receive push notifications for outfit analyses, style trends, and promotions.'
          );
        } else {
          // Disable notifications
          await notificationService.disableNotifications();
          
          // Show confirmation message
          Alert.alert(
            'Notifications Disabled', 
            'You will no longer receive push notifications.'
          );
        }
      } catch (error) {
        console.error('Error toggling notifications:', error);
        // Revert the state on error
        setUser(prevUser => ({
          ...prevUser,
          [setting]: !newValue
        }));
        updateUser({ [setting]: !newValue });
        Alert.alert(
          'Settings Update Failed', 
          'Failed to update notification settings. Please try again later.'
        );
        return;
      }
    }
    
    // Persist to backend for all settings
    try {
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

  const toggleStylePreference = async (style) => {
    const updated = { ...stylePreferences, [style]: !stylePreferences[style] };
    setStylePreferences(updated); // optimistic update
    setStylePrefsSaving(true);
    try {
      await userApi.updateStylePreferences({ preferred_styles: boolMapToStyleList(updated) });
      updateUser({ stylePreferences: updated });
    } catch (error) {
      console.error('Error saving style preferences:', error);
      setStylePreferences(stylePreferences); // rollback
      Alert.alert('Save Failed', 'Could not save your style preference. Please try again.');
    } finally {
      setStylePrefsSaving(false);
    }
  };
  
  // Handle subscription management
  const handleManageSubscription = async () => {
    try {
      const { url } = await subscriptionApi.getPortalUrl();
      await Linking.openURL(url);
    } catch (err) {
      Alert.alert('Error', 'Could not open subscription management portal.');
    }
  };

  // Handle logout
  const handleLogout = () => {
    Alert.alert(
      t('profile.logout'),
      t('profile.logoutConfirm'),
      [
        {
          text: t('common.cancel'),
          style: "cancel"
        },
        {
          text: t('profile.logout'),
          onPress: async () => {
            try {
              // Cleanup notifications before logging out
              await notificationService.disableNotifications();
              notificationService.cleanup();
            } catch (_) {
              // Non-fatal — proceed with logout regardless
            }

            try {
              await authApi.logout();
            } catch (_) {
              // Non-fatal — still clear local state even if API fails
            }

            // Clear auth state — RootNavigator handles navigation to Auth stack
            logout();
          }
        }
      ]
    );
  };

  const handleExportData = async () => {
    Alert.alert(
      'Export My Data',
      'We will send a complete copy of your personal data as a JSON file to your registered email address. This may take a moment.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send to My Email',
          onPress: async () => {
            try {
              await userApi.requestDataExport();
              Alert.alert(
                'Export Sent',
                'Your data export has been sent to your registered email address.',
              );
            } catch (error) {
              console.error('Export data error:', error);
              const isRateLimited = error?.response?.status === 429;
              Alert.alert(
                'Export Failed',
                isRateLimited
                  ? 'You have requested too many exports. Please wait an hour before trying again.'
                  : 'Unable to send your data export. Please try again later.',
              );
            }
          },
        },
      ],
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to permanently delete your account? This will remove all your outfits, style preferences, and personal data. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Final Confirmation',
              'This will permanently delete your account and all associated data. There is no way to recover your account after this.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Yes, Delete Forever',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await userApi.deleteAccount();
                      Alert.alert(
                        'Account Deleted',
                        'Your account and all associated data have been permanently deleted. You can create a new account at any time.',
                        [{ text: 'OK', onPress: () => logout() }]
                      );
                    } catch (error) {
                      console.error('Delete account error:', error);
                      Alert.alert('Error', 'Unable to delete account. Please try again later.');
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  // Dynamic styles based on current theme
  const dynamicStyles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    content: {
      padding: 20,
    },
    section: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 16,
      marginBottom: 20,
      shadowColor: theme.black,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDarkMode ? 0.3 : 0.1,
      shadowRadius: 4,
      elevation: isDarkMode ? 8 : 2,
    },
    sectionTitle: {
      fontSize: 18,
      fontWeight: '600',
      color: theme.text.primary,
      marginBottom: 12,
    },
    sectionSubtitle: {
      fontSize: 14,
      color: theme.text.secondary,
      marginBottom: 16,
    },
    settingItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDarkMode ? theme.lightGray : theme.lightGray,
    },
    settingLabel: {
      fontSize: 16,
      color: theme.text.primary,
    },
    settingButton: {
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: isDarkMode ? theme.lightGray : theme.lightGray,
    },
    settingButtonText: {
      fontSize: 16,
      color: theme.text.primary,
    },
    profileHeader: {
      alignItems: 'center',
      marginBottom: 24,
    },
    userName: {
      fontSize: 24,
      fontWeight: 'bold',
      color: theme.text.primary,
      marginBottom: 4,
    },
    userEmail: {
      fontSize: 14,
      color: theme.text.secondary,
      marginBottom: 12,
    },
    subscriptionText: {
      fontSize: 14,
      fontWeight: '600',
    },
    upgradeButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.white,
    },
    upgradeButton: {
      paddingHorizontal: 20,
      paddingVertical: 10,
      backgroundColor: theme.primary,
      borderRadius: 8,
    },
    statNumber: {
      fontSize: 28,
      fontWeight: 'bold',
      color: theme.primary,
      marginBottom: 4,
    },
    statLabel: {
      fontSize: 12,
      color: theme.text.secondary,
      textAlign: 'center',
    },
    stylePreferenceText: {
      fontSize: 14,
      fontWeight: '500',
      color: theme.text.primary,
    },
    stylePreferenceTextSelected: {
      color: theme.white,
    },
    stylePreferenceButton: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 8,
      margin: 4,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.lightGray,
    },
    stylePreferenceSelected: {
      backgroundColor: theme.primary,
      borderColor: theme.primary,
    },
  });

  return (
    <SafeAreaView style={dynamicStyles.container}>
      <AppHeader
        title={t('profile.title')}
        onBackPress={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={dynamicStyles.content}>
        {/* Profile Header */}
        <View style={dynamicStyles.profileHeader}>
          <View style={styles.profileImageContainer}>
            {avatarEmoji ? (
              <View style={styles.profileImagePlaceholder}>
                <Text style={styles.profileEmojiAvatar}>{avatarEmoji}</Text>
              </View>
            ) : user.profileImage ? (
              <Image source={{ uri: user.profileImage }} style={styles.profileImage} />
            ) : (
              <View style={styles.profileImagePlaceholder}>
                {authUser?.gender === 'male' ? (
                  <Text style={styles.profileEmojiAvatar}>🔥</Text>
                ) : authUser?.gender === 'female' ? (
                  <Text style={styles.profileEmojiAvatar}>❤️</Text>
                ) : authUser?.gender === 'other' ? (
                  <Text style={styles.profileEmojiAvatar}>⭐</Text>
                ) : (
                  <Text style={styles.profileInitials}>
                    {user.name ? user.name.split(' ').filter(Boolean).map(n => n[0]).join('').toUpperCase() : '?'}
                  </Text>
                )}
              </View>
            )}
            <TouchableOpacity style={styles.editImageButton} onPress={() => setShowEmojiPicker(true)}>
              <MaterialCommunityIcons name="pencil" size={14} color={LIGHT_THEME.text.primary} />
            </TouchableOpacity>
          </View>
          
          <Text style={dynamicStyles.userName}>{user.name}</Text>
          <Text style={dynamicStyles.userEmail}>{user.email}</Text>
          
          <View style={[
            styles.subscriptionBadge,
            { backgroundColor: user.subscription === 'premium' ? '#FFD700' : theme.lightGray }
          ]}>
            <Text style={[
              dynamicStyles.subscriptionText,
              { color: user.subscription === 'premium' ? '#000' : theme.text.secondary }
            ]}>
              {user.subscription === 'premium' ? t('subscription.premium') : t('subscription.free')}
            </Text>
          </View>
          <StyleLevelBadge averageScore={averageScore} showProgress={true} />
          {user.subscription === 'premium' ? (
            <TouchableOpacity
              style={dynamicStyles.upgradeButton}
              onPress={handleManageSubscription}
            >
              <Text style={dynamicStyles.upgradeButtonText}>{t('subscription.manageSubscription')}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={dynamicStyles.upgradeButton}
              onPress={() => navigation.getParent()?.navigate(SCREENS.SUBSCRIPTION)}
            >
              <Text style={dynamicStyles.upgradeButtonText}>{t('subscription.upgradeToPremium')}</Text>
            </TouchableOpacity>
          )}

        </View>
        
        {/* Usage Stats Section */}
        <View style={dynamicStyles.section}>
          <View style={styles.activityHeader}>
            <Text style={dynamicStyles.sectionTitle}>{t('profile.accountSection')}</Text>
            <View style={styles.monthBadge}>
              <Text style={styles.monthBadgeText}>
                {user.subscription === 'premium' ? t('quota.unlimited') : `${user.analysisCountThisMonth} ${t('profile.stats.thisMonth')}`}
              </Text>
            </View>
          </View>

          <View style={styles.statsContainer}>
            <View style={styles.statItem}>
              <Text style={dynamicStyles.statNumber}>{user.analyzedOutfitsCount}</Text>
              <Text style={dynamicStyles.statLabel}>{t('profile.stats.outfitsAnalyzed')}</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={dynamicStyles.statNumber}>{user.savedOutfitsCount}</Text>
              <Text style={dynamicStyles.statLabel}>{t('profile.stats.savedOutfits')}</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statItem}>
              <Text style={dynamicStyles.statNumber}>{user.totalCombinations}</Text>
              <Text style={dynamicStyles.statLabel}>{t('profile.stats.combinations')}</Text>
            </View>
          </View>

          {/* Remaining Feature Usage */}
          <View style={styles.quotaSection}>
            <Text style={styles.quotaSectionTitle}>
              {user.subscription === 'premium' ? t('quota.unlimited') : t('quota.upgradeForMore')}
            </Text>
            <View style={styles.quotaGrid}>
            {Object.values(FEATURE_TYPES).map((feature) => {
              const isLocked = requiresUpgrade(feature.id);
              const quota = quotas[feature.id];
              const remaining = getRemainingQuota(feature.id);
              const total = quota?.limit ?? feature.defaultLimit;
              const usedPct = total > 0 ? Math.min(100, ((total - remaining) / total) * 100) : 100;
              const timeLeft = getTimeUntilReset(feature.id);

              const featureIcon = FEATURE_ICONS[feature.id];

              const isComingSoon = feature.id === 'style_search' || feature.id === 'virtual_tryon';
              const isUnlimited = total >= 999;

              return (
                <View key={feature.id} style={[styles.quotaCard, (isLocked || isComingSoon) && styles.quotaCardLocked]}>
                  <MaterialCommunityIcons
                    name={featureIcon?.name ?? 'star-outline'}
                    size={24}
                    color={(isLocked || isComingSoon) ? theme.text.secondary : featureIcon?.color}
                    style={styles.quotaCardIcon}
                  />
                  <Text style={[styles.quotaCardName, (isLocked || isComingSoon) && styles.quotaCardNameDim]} numberOfLines={1}>
                    {feature.name}
                  </Text>
                  {isComingSoon ? (
                    <View style={styles.quotaCardLockRow}>
                      <MaterialCommunityIcons name="clock-outline" size={12} color={theme.text.secondary} />
                      <Text style={styles.quotaCardLockLabel}> {t('profile.comingSoon')}</Text>
                    </View>
                  ) : isLocked ? (
                    <View style={styles.quotaCardLockRow}>
                      <MaterialCommunityIcons name="lock-outline" size={12} color={theme.text.secondary} />
                      <Text style={styles.quotaCardLockLabel}> {t('subscription.premium')}</Text>
                    </View>
                  ) : isUnlimited ? (
                    <>
                      <Text style={[styles.quotaCardCount, { color: '#27ae60' }]}>∞</Text>
                      <Text style={styles.quotaCardReset}>{t('quota.unlimited')}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={[styles.quotaCardCount, remaining === 0 && styles.quotaCardCountEmpty]}>
                        {remaining}
                        <Text style={styles.quotaCardTotal}> / {total}</Text>
                      </Text>
                      <View style={styles.quotaBarBg}>
                        <View
                          style={[
                            styles.quotaBarFill,
                            { width: `${usedPct}%` },
                            remaining === 0 && styles.quotaBarFillEmpty
                          ]}
                        />
                      </View>
                      <Text style={styles.quotaCardReset}>
                        {timeLeft ? t('profile.resetsIn', { timeLeft }) : t('profile.perPeriod', { period: feature.period })}
                      </Text>
                    </>
                  )}
                </View>
              );
            })}
            </View>
          </View>
        </View>

        {/* Style Preferences Section */}
        <View style={dynamicStyles.section}>
          <View style={styles.stylePrefsHeader}>
            <Text style={dynamicStyles.sectionTitle}>{t('profile.stylePreferences')}</Text>
            {stylePrefsSaving && (
              <ActivityIndicator size="small" color={theme.primary} style={styles.stylePrefsSpinner} />
            )}
          </View>
          <Text style={dynamicStyles.sectionSubtitle}>
            {t('profile.stylePreferencesSubtitle')}
          </Text>

          {stylePrefsLoading ? (
            <ActivityIndicator size="small" color={theme.primary} style={styles.stylePrefsLoader} />
          ) : (
            <View style={styles.stylePreferences}>
              {STYLE_OPTIONS.map((style) => {
                const isSelected = !!stylePreferences[style];
                return (
                  <TouchableOpacity
                    key={style}
                    style={[
                      dynamicStyles.stylePreferenceButton,
                      isSelected && dynamicStyles.stylePreferenceSelected,
                    ]}
                    onPress={() => toggleStylePreference(style)}
                    disabled={stylePrefsSaving}
                  >
                    <Text
                      style={[
                        dynamicStyles.stylePreferenceText,
                        isSelected && dynamicStyles.stylePreferenceTextSelected,
                      ]}
                    >
                      {t(`profile.styleOptions.${style}`)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
        
        {/* Settings Section */}
        <View style={dynamicStyles.section}>
          <Text style={dynamicStyles.sectionTitle}>{t('profile.settingsSection')}</Text>

          <View style={dynamicStyles.settingItem}>
            <Text style={dynamicStyles.settingLabel}>{t('profile.notifications')}</Text>
            <Switch
              trackColor={{ false: theme.lightGray, true: theme.primary }}
              thumbColor={theme.white}
              ios_backgroundColor={theme.lightGray}
              onValueChange={() => toggleSwitch('notifications')}
              value={user.notifications}
            />
          </View>
          
          <View style={dynamicStyles.settingItem}>
            <Text style={dynamicStyles.settingLabel}>{t('profile.darkMode')}</Text>
            <Switch
              trackColor={{ false: theme.lightGray, true: theme.primary }}
              thumbColor={theme.white}
              ios_backgroundColor={theme.lightGray}
              onValueChange={toggleTheme}
              value={isDarkMode}
            />
          </View>

          <View style={dynamicStyles.settingItem}>
            <Text style={dynamicStyles.settingLabel}>{t('profile.language')}</Text>
            <LanguagePicker />
          </View>

          <TouchableOpacity
            style={dynamicStyles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.WEEKLY_REPORT)}
          >
            <Text style={dynamicStyles.settingButtonText}>Weekly Style Report</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={dynamicStyles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.CHANGE_PASSWORD)}
          >
            <Text style={dynamicStyles.settingButtonText}>{t('profile.changePassword')}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={dynamicStyles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.PRIVACY_POLICY)}
          >
            <Text style={dynamicStyles.settingButtonText}>{t('legal.privacyPolicy')}</Text>
          </TouchableOpacity>
          
          <TouchableOpacity
            style={dynamicStyles.settingButton}
            onPress={() => navigation.getParent()?.navigate(SCREENS.TERMS_OF_SERVICE)}
          >
            <Text style={dynamicStyles.settingButtonText}>{t('legal.termsOfService')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={dynamicStyles.settingButton}
            onPress={handleExportData}
          >
            <Text style={dynamicStyles.settingButtonText}>{t('profile.exportData')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[dynamicStyles.settingButton, { borderBottomWidth: 0 }]}
            onPress={handleDeleteAccount}
          >
            <Text style={[dynamicStyles.settingButtonText, { color: '#FF3B30' }]}>{t('profile.deleteAccount')}</Text>
          </TouchableOpacity>
        </View>
        
        {/* Logout Button */}
        <TouchableOpacity 
          style={styles.logoutButton}
          onPress={handleLogout}
        >
          <LogoutIcon size={20} color={theme.white} style={styles.logoutIcon} />
          <Text style={styles.logoutButtonText}>{t('profile.logout')}</Text>
        </TouchableOpacity>
      </ScrollView>

      <Modal
        visible={showEmojiPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEmojiPicker(false)}
      >
        <TouchableOpacity
          style={styles.emojiPickerBackdrop}
          activeOpacity={1}
          onPress={() => setShowEmojiPicker(false)}
        />
        <View style={styles.emojiPickerSheet}>
          <View style={styles.emojiPickerHandle} />
          <Text style={styles.emojiPickerTitle}>{t('profile.chooseAvatar')}</Text>
          <FlatList
            data={AVATAR_EMOJIS}
            keyExtractor={(item) => item}
            numColumns={8}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[styles.emojiItem, avatarEmoji === item && styles.emojiItemSelected]}
                onPress={() => handleSelectEmoji(item)}
              >
                <Text style={styles.emojiText}>{item}</Text>
              </TouchableOpacity>
            )}
          />
          {avatarEmoji && (
            <TouchableOpacity style={styles.emojiClearBtn} onPress={() => handleSelectEmoji(null)}>
              <Text style={styles.emojiClearText}>Remove avatar</Text>
            </TouchableOpacity>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LIGHT_THEME.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: LIGHT_THEME.primary,
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  backButtonText: {
    fontSize: 24,
    color: LIGHT_THEME.white,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: LIGHT_THEME.white,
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
    borderWidth: 1,
    borderColor: LIGHT_THEME.white,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: LIGHT_THEME.white,
      shadowColor: LIGHT_THEME.black,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 3,
    
  },
  profileInitials: {
    fontSize: 36,
    fontWeight: 'bold',
    color: LIGHT_THEME.text.primary,
  },
  editImageButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: LIGHT_THEME.white,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LIGHT_THEME.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: '0px 2px 2px rgba(0, 0, 0, 0.1)',
    elevation: 2,
  },
  editImageButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: LIGHT_THEME.text.primary,
  },
  userName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: LIGHT_THEME.text.primary,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: LIGHT_THEME.text.secondary,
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
    backgroundColor: LIGHT_THEME.primary,
    borderRadius: 8,
  },
  upgradeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: LIGHT_THEME.white,
  },
  fundUsButton: {
    marginTop: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#009CDE',
    borderRadius: 8,
  },
  fundUsButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  section: {
    backgroundColor: LIGHT_THEME.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.1)',
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: LIGHT_THEME.text.primary,
    marginBottom: 12,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: LIGHT_THEME.text.secondary,
    marginBottom: 16,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  monthBadge: {
    backgroundColor: LIGHT_THEME.lightGray,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  monthBadgeText: {
    fontSize: 11,
    color: LIGHT_THEME.text.secondary,
    fontWeight: '500',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LIGHT_THEME.lightGray,
    paddingVertical: 16,
    marginBottom: 16,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 28,
    fontWeight: 'bold',
    color: LIGHT_THEME.primary,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: LIGHT_THEME.text.secondary,
    textAlign: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: LIGHT_THEME.lightGray,
    marginVertical: 4,
  },
  quotaSection: {
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LIGHT_THEME.lightGray,
    padding: 14,
  },
  quotaSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: LIGHT_THEME.text.primary,
    marginBottom: 12,
  },
  quotaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  quotaCard: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#FAFAFA',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: LIGHT_THEME.lightGray,
  },
  quotaCardLocked: {
    opacity: 0.55,
  },
  quotaCardIcon: {
    marginBottom: 6,
  },
  quotaCardName: {
    fontSize: 11,
    fontWeight: '600',
    color: LIGHT_THEME.text.primary,
    marginBottom: 6,
  },
  quotaCardNameDim: {
    color: LIGHT_THEME.text.secondary,
  },
  quotaCardLockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  quotaCardLockLabel: {
    fontSize: 11,
    color: LIGHT_THEME.text.secondary,
  },
  quotaCardCount: {
    fontSize: 22,
    fontWeight: 'bold',
    color: LIGHT_THEME.primary,
    lineHeight: 26,
  },
  quotaCardCountEmpty: {
    color: '#FF3B30',
  },
  quotaCardTotal: {
    fontSize: 13,
    fontWeight: '400',
    color: LIGHT_THEME.text.secondary,
  },
  quotaBarBg: {
    height: 4,
    backgroundColor: LIGHT_THEME.lightGray,
    borderRadius: 2,
    marginVertical: 6,
    overflow: 'hidden',
  },
  quotaBarFill: {
    height: 4,
    backgroundColor: LIGHT_THEME.primary,
    borderRadius: 2,
  },
  quotaBarFillEmpty: {
    backgroundColor: '#FF3B30',
  },
  quotaCardReset: {
    fontSize: 10,
    color: LIGHT_THEME.text.secondary,
  },
  stylePrefsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stylePrefsSpinner: {
    marginLeft: 8,
  },
  stylePrefsLoader: {
    marginVertical: 20,
    alignSelf: 'center',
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
    backgroundColor: LIGHT_THEME.white,
    borderWidth: 1,
    borderColor: LIGHT_THEME.lightGray,
  },
  stylePreferenceSelected: {
    backgroundColor: LIGHT_THEME.primary,
    borderColor: LIGHT_THEME.primary,
  },
  stylePreferenceText: {
    fontSize: 14,
    fontWeight: '500',
    color: LIGHT_THEME.text.primary,
  },
  stylePreferenceTextSelected: {
    color: LIGHT_THEME.white,
  },
  settingItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: LIGHT_THEME.lightGray,
  },
  settingLabel: {
    fontSize: 16,
    color: LIGHT_THEME.text.primary,
  },
  settingButton: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: LIGHT_THEME.lightGray,
  },
  settingButtonText: {
    fontSize: 16,
    color: LIGHT_THEME.text.primary,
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
    color: LIGHT_THEME.white,
  },
  profileEmojiAvatar: {
    fontSize: 48,
  },
  emojiPickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  emojiPickerSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
  },
  emojiPickerHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#ddd',
    alignSelf: 'center',
    marginBottom: 16,
  },
  emojiPickerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: LIGHT_THEME.text.primary,
    marginBottom: 16,
    textAlign: 'center',
  },
  emojiItem: {
    flex: 1,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    margin: 2,
  },
  emojiItemSelected: {
    backgroundColor: LIGHT_THEME.primary + '30',
  },
  emojiText: {
    fontSize: 28,
  },
  emojiClearBtn: {
    marginTop: 16,
    alignItems: 'center',
  },
  emojiClearText: {
    color: LIGHT_THEME.text.secondary,
    fontSize: 14,
  },
});

export default ProfileScreen;