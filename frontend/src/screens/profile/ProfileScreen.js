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
import { AppHeader } from '../../components';
import LanguagePicker from '../../components/LanguagePicker';
import { getLevelFromScore, getProgressToNextLevel, STYLE_LEVELS } from '../../utils/styleLevel';
import { makeEditorialStyles } from '../../design-system/editorial';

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

  // Level data derived from average score
  const level        = getLevelFromScore(averageScore);
  const levelProgress = getProgressToNextLevel(averageScore);
  const isMaxLevel   = level.id === STYLE_LEVELS.length;
  const nextLevel    = !isMaxLevel ? STYLE_LEVELS[level.id] : null;

  // Navigation rows for settings section
  const navRows = [
    { label: 'Weekly Style Report',       screen: SCREENS.WEEKLY_REPORT },
    { label: t('profile.changePassword'), screen: SCREENS.CHANGE_PASSWORD },
    { label: t('legal.privacyPolicy'),    screen: SCREENS.PRIVACY_POLICY },
    { label: t('legal.termsOfService'),   screen: SCREENS.TERMS_OF_SERVICE },
  ];

  const E = makeEditorialStyles(theme, isDarkMode);

  // Editorial design system — computed inside component for theme access
  const S = {
    container:  { flex: 1, backgroundColor: theme.background },
    scroll:     { paddingBottom: 48 },

    // Hero
    hero:         { backgroundColor: theme.surface, paddingHorizontal: 28, paddingTop: 36, paddingBottom: 32, alignItems: 'center', marginBottom: 2 },
    avatarWrap:   { position: 'relative', marginBottom: 22 },
    avatarCircle: { width: 100, height: 100, borderWidth: 1, borderColor: level.color + '50', justifyContent: 'center', alignItems: 'center', backgroundColor: isDarkMode ? theme.background : '#FAFAFA' },
    avatarEmoji:  { fontSize: 46 },
    avatarInitials: { fontSize: 34, fontWeight: '300', color: theme.text.primary, letterSpacing: 2 },
    avatarImg:    { width: 96, height: 96 },
    avatarEdit:   { position: 'absolute', bottom: 2, right: 2, width: 26, height: 26, backgroundColor: theme.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.lightGray, justifyContent: 'center', alignItems: 'center' },
    heroName:     { fontSize: 22, fontWeight: '300', letterSpacing: 5, color: theme.text.primary, textAlign: 'center', marginBottom: 10 },
    heroRule:     { width: 32, height: StyleSheet.hairlineWidth, backgroundColor: level.color, marginBottom: 10 },
    heroBadgeRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
    heroLevelName:{ fontSize: 10, fontWeight: '700', letterSpacing: 2, color: level.color },
    heroDot:      { fontSize: 10, color: theme.text.secondary, marginHorizontal: 8 },
    heroPlan:     { fontSize: 10, fontWeight: '700', letterSpacing: 2, color: user.subscription === 'premium' ? '#C9A042' : theme.text.secondary },
    heroEmail:    { fontSize: 11, color: theme.text.secondary, letterSpacing: 0.5, marginBottom: 22 },

    // Level progress
    progressWrap:  { width: '100%', marginBottom: 24, paddingHorizontal: 8 },
    progressTrack: { height: 2, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)', overflow: 'hidden', marginBottom: 5 },
    progressFill:  { height: 2, backgroundColor: level.color },
    progressLabel: { fontSize: 9, color: theme.text.secondary, letterSpacing: 1.5, textAlign: 'center' },

    // Stats
    statsRow:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', marginBottom: 28 },
    statBlock: { flex: 1, alignItems: 'center' },
    statNum:   { fontSize: 26, fontWeight: '200', color: theme.text.primary, letterSpacing: 2, lineHeight: 30 },
    statLbl:   { fontSize: 8, fontWeight: '700', color: theme.text.secondary, letterSpacing: 1.5, marginTop: 3 },
    statSep:   { fontSize: 14, color: theme.lightGray, paddingBottom: 10 },

    // CTA buttons
    ctaOutline:     { borderWidth: 1, borderColor: theme.text.primary, paddingVertical: 11, width: '100%', alignItems: 'center' },
    ctaOutlineText: { fontSize: 9, fontWeight: '700', letterSpacing: 2.5, color: theme.text.primary },
    ctaFilled:      { backgroundColor: theme.primary, paddingVertical: 11, width: '100%', alignItems: 'center' },
    ctaFilledText:  { fontSize: 9, fontWeight: '700', letterSpacing: 2.5, color: theme.white },

    // Sections
    section:      { backgroundColor: theme.surface, paddingHorizontal: 24, paddingTop: 20, paddingBottom: 8, marginBottom: 2 },
    sectionHead:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    sectionTitle: { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, color: theme.text.primary },
    sectionMeta:  { fontSize: 9, color: theme.text.secondary, letterSpacing: 1 },
    sectionSub:   { ...E.bodySmall, marginBottom: 14 },

    // Quota
    quotaGrid:    { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
    quotaCard:    { flex: 1, minWidth: '45%', borderWidth: StyleSheet.hairlineWidth, borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.1)', padding: 12, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' },
    quotaCardDim: { opacity: 0.4 },
    quotaCardName:{ fontSize: 7, fontWeight: '800', color: theme.text.secondary, letterSpacing: 1.5, marginBottom: 8 },
    quotaCount:   { fontSize: 22, fontWeight: '200', color: theme.text.primary, letterSpacing: 1 },
    quotaOf:      { fontSize: 11, fontWeight: '400', color: theme.text.secondary },
    quotaBar:     { height: 2, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)', marginVertical: 6, overflow: 'hidden' },
    quotaFill:    { height: 2, backgroundColor: theme.primary },
    quotaFillEmpty:{ backgroundColor: '#FF3B30' },
    quotaMeta:    { fontSize: 8, color: theme.text.secondary, letterSpacing: 1 },

    // Style chips
    chipWrap:   { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
    chip:       { paddingHorizontal: 14, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.text.secondary },
    chipOn:     { backgroundColor: theme.text.primary, borderColor: theme.text.primary },
    chipTxt:    { fontSize: 8, fontWeight: '700', color: theme.text.secondary, letterSpacing: 1.5 },
    chipTxtOn:  { color: theme.white },

    // Settings
    settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)' },
    settingLbl: { ...E.body, color: theme.text.primary, letterSpacing: 0.2 },

    // Logout
    logoutBtn: { marginHorizontal: 24, marginTop: 8, marginBottom: 32, paddingVertical: 14, backgroundColor: '#FF3B30', flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
    logoutTxt: { fontSize: 9, fontWeight: '800', color: '#FFF', letterSpacing: 2.5 },
  };

  return (
    <SafeAreaView style={S.container}>
      <AppHeader title={t('profile.title')} onBackPress={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={S.scroll}>

        {/* ── HERO ── */}
        <View style={S.hero}>
          <View style={S.avatarWrap}>
            <View style={S.avatarCircle}>
              {avatarEmoji ? (
                <Text style={S.avatarEmoji}>{avatarEmoji}</Text>
              ) : user.profileImage ? (
                <Image source={{ uri: user.profileImage }} style={S.avatarImg} />
              ) : user.name ? (
                <Text style={S.avatarInitials}>
                  {user.name.split(' ').filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                </Text>
              ) : (
                <Text style={S.avatarEmoji}>✨</Text>
              )}
            </View>
            <TouchableOpacity style={S.avatarEdit} onPress={() => setShowEmojiPicker(true)}>
              <MaterialCommunityIcons name="pencil" size={12} color={theme.text.secondary} />
            </TouchableOpacity>
          </View>

          <Text style={S.heroName}>{user.name?.toUpperCase()}</Text>
          <View style={S.heroRule} />

          <View style={S.heroBadgeRow}>
            <Text style={S.heroLevelName}>{level.name.toUpperCase()}</Text>
            <Text style={S.heroDot}>·</Text>
            <Text style={S.heroPlan}>
              {user.subscription === 'premium' ? 'PREMIUM' : 'FREE'}
            </Text>
          </View>

          <Text style={S.heroEmail}>{user.email}</Text>

          {/* Level progress */}
          <View style={S.progressWrap}>
            <View style={S.progressTrack}>
              <View style={[S.progressFill, { width: isMaxLevel ? '100%' : `${Math.round(levelProgress * 100)}%` }]} />
            </View>
            <Text style={S.progressLabel}>
              {isMaxLevel
                ? 'MAX LEVEL'
                : `${Math.round(levelProgress * 100)}% TO ${nextLevel?.name?.toUpperCase()}`}
            </Text>
          </View>

          {/* Stats */}
          <View style={S.statsRow}>
            <View style={S.statBlock}>
              <Text style={S.statNum}>{String(user.analyzedOutfitsCount).padStart(3, '0')}</Text>
              <Text style={S.statLbl}>ANALYSED</Text>
            </View>
            <Text style={S.statSep}>|</Text>
            <View style={S.statBlock}>
              <Text style={S.statNum}>{String(user.savedOutfitsCount).padStart(3, '0')}</Text>
              <Text style={S.statLbl}>SAVED</Text>
            </View>
            <Text style={S.statSep}>|</Text>
            <View style={S.statBlock}>
              <Text style={S.statNum}>{averageScore > 0 ? averageScore.toFixed(1) : '0.0'}</Text>
              <Text style={S.statLbl}>AVG SCORE</Text>
            </View>
          </View>

          {/* CTA */}
          {user.subscription === 'premium' ? (
            <TouchableOpacity style={S.ctaOutline} onPress={handleManageSubscription}>
              <Text style={S.ctaOutlineText}>MANAGE SUBSCRIPTION</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={S.ctaFilled}
              onPress={() => navigation.getParent()?.navigate(SCREENS.SUBSCRIPTION)}
            >
              <Text style={S.ctaFilledText}>UPGRADE TO PREMIUM</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* ── DAILY USAGE ── */}
        <View style={S.section}>
          <View style={S.sectionHead}>
            <Text style={S.sectionTitle}>DAILY USAGE</Text>
            <Text style={S.sectionMeta}>
              {user.subscription === 'premium' ? 'UNLIMITED' : `${user.analysisCountThisMonth} THIS MONTH`}
            </Text>
          </View>

          <View style={S.quotaGrid}>
            {Object.values(FEATURE_TYPES).map((feature) => {
              const isLocked = requiresUpgrade(feature.id);
              const quota = quotas[feature.id];
              const remaining = getRemainingQuota(feature.id);
              const total = quota?.limit ?? feature.defaultLimit;
              const usedPct = total > 0 ? Math.min(100, ((total - remaining) / total) * 100) : 100;
              const timeLeft = getTimeUntilReset(feature.id);
              const isComingSoon = feature.id === 'style_search' || feature.id === 'virtual_tryon';
              const isUnlimited = total >= 999;

              return (
                <View key={feature.id} style={[S.quotaCard, (isLocked || isComingSoon) && S.quotaCardDim]}>
                  <Text style={S.quotaCardName}>{feature.name.toUpperCase()}</Text>
                  {isComingSoon ? (
                    <Text style={[S.quotaOf, { fontSize: 9 }]}>COMING SOON</Text>
                  ) : isLocked ? (
                    <Text style={[S.quotaOf, { fontSize: 9 }]}>PREMIUM ONLY</Text>
                  ) : isUnlimited ? (
                    <>
                      <Text style={[S.quotaCount, { color: '#27ae60' }]}>∞</Text>
                      <Text style={S.quotaMeta}>UNLIMITED</Text>
                    </>
                  ) : (
                    <>
                      <Text style={[S.quotaCount, remaining === 0 && { color: '#FF3B30' }]}>
                        {remaining}
                        <Text style={S.quotaOf}> / {total}</Text>
                      </Text>
                      <View style={S.quotaBar}>
                        <View style={[S.quotaFill, { width: `${usedPct}%` }, remaining === 0 && S.quotaFillEmpty]} />
                      </View>
                      <Text style={S.quotaMeta}>
                        {timeLeft
                          ? `RESETS IN ${String(timeLeft).toUpperCase()}`
                          : (feature.period || '').toUpperCase()}
                      </Text>
                    </>
                  )}
                </View>
              );
            })}
          </View>
        </View>

        {/* ── STYLE IDENTITY ── */}
        <View style={S.section}>
          <View style={S.sectionHead}>
            <Text style={S.sectionTitle}>STYLE IDENTITY</Text>
            {stylePrefsSaving && <ActivityIndicator size="small" color={theme.primary} />}
          </View>
          <Text style={S.sectionSub}>{t('profile.stylePreferencesSubtitle')}</Text>

          {stylePrefsLoading ? (
            <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 16 }} />
          ) : (
            <View style={S.chipWrap}>
              {STYLE_OPTIONS.map((style) => {
                const on = !!stylePreferences[style];
                return (
                  <TouchableOpacity
                    key={style}
                    style={[S.chip, on && S.chipOn]}
                    onPress={() => toggleStylePreference(style)}
                    disabled={stylePrefsSaving}
                  >
                    <Text style={[S.chipTxt, on && S.chipTxtOn]}>
                      {t(`profile.styleOptions.${style}`).toUpperCase()}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* ── SETTINGS ── */}
        <View style={S.section}>
          <View style={S.sectionHead}>
            <Text style={S.sectionTitle}>SETTINGS</Text>
          </View>

          <View style={S.settingRow}>
            <Text style={S.settingLbl}>{t('profile.notifications')}</Text>
            <Switch
              trackColor={{ false: theme.lightGray, true: theme.primary }}
              thumbColor={theme.white}
              ios_backgroundColor={theme.lightGray}
              onValueChange={() => toggleSwitch('notifications')}
              value={user.notifications}
            />
          </View>

          <View style={S.settingRow}>
            <Text style={S.settingLbl}>{t('profile.darkMode')}</Text>
            <Switch
              trackColor={{ false: theme.lightGray, true: theme.primary }}
              thumbColor={theme.white}
              ios_backgroundColor={theme.lightGray}
              onValueChange={toggleTheme}
              value={isDarkMode}
            />
          </View>

          <View style={S.settingRow}>
            <Text style={S.settingLbl}>{t('profile.language')}</Text>
            <LanguagePicker />
          </View>

          {navRows.map((row) => (
            <TouchableOpacity
              key={row.label}
              style={S.settingRow}
              onPress={() => navigation.getParent()?.navigate(row.screen)}
            >
              <Text style={S.settingLbl}>{row.label}</Text>
              <MaterialCommunityIcons name="chevron-right" size={18} color={theme.text.secondary} />
            </TouchableOpacity>
          ))}

          <TouchableOpacity style={S.settingRow} onPress={handleExportData}>
            <Text style={S.settingLbl}>{t('profile.exportData')}</Text>
            <MaterialCommunityIcons name="chevron-right" size={18} color={theme.text.secondary} />
          </TouchableOpacity>

          <TouchableOpacity style={[S.settingRow, { borderBottomWidth: 0 }]} onPress={handleDeleteAccount}>
            <Text style={[S.settingLbl, { color: '#FF3B30' }]}>{t('profile.deleteAccount')}</Text>
            <MaterialCommunityIcons name="chevron-right" size={18} color="#FF3B30" />
          </TouchableOpacity>
        </View>

        {/* ── LOGOUT ── */}
        <TouchableOpacity style={S.logoutBtn} onPress={handleLogout}>
          <Text style={S.logoutTxt}>LOGOUT</Text>
        </TouchableOpacity>

      </ScrollView>

      <Modal
        visible={showEmojiPicker}
        transparent
        animationType="slide"
        onRequestClose={() => setShowEmojiPicker(false)}
      >
        <TouchableOpacity
          style={emojiStyles.backdrop}
          activeOpacity={1}
          onPress={() => setShowEmojiPicker(false)}
        />
        <View style={emojiStyles.sheet}>
          <View style={emojiStyles.handle} />
          <Text style={emojiStyles.title}>{t('profile.chooseAvatar')}</Text>
          <FlatList
            data={AVATAR_EMOJIS}
            keyExtractor={(item) => item}
            numColumns={8}
            scrollEnabled={false}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[emojiStyles.item, avatarEmoji === item && emojiStyles.itemSelected]}
                onPress={() => handleSelectEmoji(item)}
              >
                <Text style={emojiStyles.emoji}>{item}</Text>
              </TouchableOpacity>
            )}
          />
          {avatarEmoji && (
            <TouchableOpacity style={emojiStyles.clearBtn} onPress={() => handleSelectEmoji(null)}>
              <Text style={emojiStyles.clearTxt}>Remove avatar</Text>
            </TouchableOpacity>
          )}
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const emojiStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: '#fff',
    padding: 20,
    paddingBottom: 40,
  },
  handle: {
    width: 32,
    height: 2,
    backgroundColor: 'rgba(0,0,0,0.15)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: LIGHT_THEME.text.primary,
    marginBottom: 16,
    textAlign: 'center',
  },
  item: {
    flex: 1,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    margin: 2,
  },
  itemSelected: {
    backgroundColor: LIGHT_THEME.primary + '25',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: LIGHT_THEME.primary,
  },
  emoji: {
    fontSize: 28,
  },
  clearBtn: {
    marginTop: 16,
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  clearTxt: {
    color: LIGHT_THEME.text.secondary,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
  },
});

export default ProfileScreen;