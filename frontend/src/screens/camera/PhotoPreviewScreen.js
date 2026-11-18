import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  Alert,
  Dimensions,
  SafeAreaView,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { SparkleIcon, MessageCircleIcon } from '../../utils/Icons';
import { CommonActions } from '@react-navigation/native';
import useAuthStore from '../../store/zustand/authStore';
import useQuotaStore from '../../store/zustand/quotaStore';
import { localPhotoStorage } from '../../services/localPhotoStorage';
import { showErrorAlert } from '../../utils/errorUtils';
import AIChatModal from '../../components/chat/AIChatModal';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const IMAGE_HEIGHT = SCREEN_HEIGHT * 0.52;

const CAMERA_ROLL_PREF_KEY = 'camera_roll_save_preference'; // 'enabled' | 'declined'

const maybeSaveToCameraRoll = async (photoUri, t) => {
  try {
    const pref = await AsyncStorage.getItem(CAMERA_ROLL_PREF_KEY);

    if (pref === 'declined') return;

    if (pref === 'enabled') {
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status === 'granted') {
        await MediaLibrary.saveToLibraryAsync(photoUri);
      }
      return;
    }

    // First time — ask the user
    return new Promise((resolve) => {
      Alert.alert(
        t('camera.saveToCameraRollTitle'),
        t('camera.saveToCameraRollBody'),
        [
          {
            text: t('camera.noThanks'),
            style: 'cancel',
            onPress: async () => {
              await AsyncStorage.setItem(CAMERA_ROLL_PREF_KEY, 'declined');
              resolve();
            },
          },
          {
            text: t('camera.yesSavePhotos'),
            onPress: async () => {
              await AsyncStorage.setItem(CAMERA_ROLL_PREF_KEY, 'enabled');
              const { status } = await MediaLibrary.requestPermissionsAsync();
              if (status === 'granted') {
                await MediaLibrary.saveToLibraryAsync(photoUri);
              }
              resolve();
            },
          },
        ],
      );
    });
  } catch (err) {
    // Non-critical — never block analysis flow
    console.warn('Camera roll save failed:', err);
  }
};

const PhotoPreviewScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const { photoUri, timestamp, source = 'camera' } = route.params || {};
  const [occasion, setOccasion] = useState('casual');
  const [chatModalVisible, setChatModalVisible] = useState(false);
  const [photoBase64, setPhotoBase64] = useState(null);

  const quotas = useQuotaStore(state => state.quotas);
  const subscriptionTier = useQuotaStore(state => state.subscriptionTier);
  const isPremium = subscriptionTier === 'premium';
  const refreshQuotas = useQuotaStore(state => state.refreshQuotas);
  const detailedQuota = quotas?.detailed_analysis;
  const quickScoreQuota = quotas?.quick_score;

  useEffect(() => {
    refreshQuotas();
  }, [subscriptionTier]);

  const handleRetakePhoto = () => {
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: 'CameraCapture' }],
      })
    );
  };

  const handleAnalyzeOutfit = async () => {
    if (!photoUri) {
      Alert.alert(t('common.error'), t('camera.errors.noPhoto'));
      return;
    }

    const token = useAuthStore.getState().token;
    if (!token) {
      Alert.alert(
        t('camera.errors.authRequired'),
        t('camera.errors.loginToAnalyze'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) },
        ]
      );
      return;
    }

    try {
      const saveResult = await localPhotoStorage.savePhotoLocally(photoUri, {
        occasion,
        timestamp,
      });

      if (!saveResult.success) {
        throw new Error('Failed to save photo locally: ' + saveResult.error);
      }

      if (source === 'camera') {
        await maybeSaveToCameraRoll(photoUri, t);
      }

      navigation.navigate(SCREENS.INSIGHTS, {
        screen: SCREENS.DETAILED_ANALYSIS_LOADING,
        params: {
          imageUri: photoUri,
          userContext: { occasion },
        },
      });
    } catch (error) {
      console.error('Error preparing analysis:', error);
      showErrorAlert(error, {
        title: t('camera.errors.analysisFailed'),
        defaultMessage: t('camera.errors.analysisFailedBody'),
        onRetry: () => handleAnalyzeOutfit(),
      });
    }
  };

  const handleQuickScore = () => {
    if (!photoUri) return;
    const token = useAuthStore.getState().token;
    if (!token) {
      Alert.alert(t('camera.errors.authRequired'), t('camera.errors.loginToQuickScore'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) },
      ]);
      return;
    }
    navigation.navigate(SCREENS.INSIGHTS, {
      screen: SCREENS.QUICK_SCORE,
      params: { imageUri: photoUri },
    });
  };

  const occasionOptions = [
    { id: 'casual',   label: t('camera.preview.casual') },
    { id: 'business', label: t('camera.preview.business') },
    { id: 'formal',   label: t('camera.preview.formal') },
    { id: 'athletic', label: t('camera.preview.athletic') },
  ];

  const detailedLeft = isPremium
    ? '∞'
    : `${Math.max(0, (detailedQuota?.limit || 0) - (detailedQuota?.used || 0))} ${t('camera.preview.left')}`;

  const quickLeft = isPremium
    ? '∞'
    : `${Math.max(0, (quickScoreQuota?.limit || 0) - (quickScoreQuota?.used || 0))} ${t('camera.preview.left')}`;

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>

      {/* ── HERO PHOTO — full bleed, no padding ── */}
      <View style={styles.hero}>
        {photoUri ? (
          <Image source={{ uri: photoUri }} style={styles.heroImage} resizeMode="cover" />
        ) : (
          <View style={styles.heroPlaceholder}>
            <Text style={[styles.heroPlaceholderText, { color: theme.white }]}>{t('camera.preview.noPhotoAvailable')}</Text>
          </View>
        )}
      </View>

      {/* ── CONTROLS ── */}
      <ScrollView
        style={[styles.sheet, { backgroundColor: theme.background }]}
        contentContainerStyle={styles.sheetInner}
        showsVerticalScrollIndicator={false}
      >

        {/* Occasion + Analyze — visually grouped to show they belong together */}
        <View style={styles.primaryGroup}>
          <Text style={[styles.groupLabel, { color: theme.text.secondary }]}>
            {t('camera.preview.occasionTitle').toUpperCase()}
          </Text>
          <View style={styles.pillRow}>
            {occasionOptions.map(opt => (
              <TouchableOpacity
                key={opt.id}
                style={[
                  styles.pill,
                  { borderColor: hairlineColor },
                  occasion === opt.id && { backgroundColor: theme.text.primary, borderColor: theme.text.primary },
                ]}
                onPress={() => setOccasion(opt.id)}
                activeOpacity={0.7}
              >
                <Text style={[
                  styles.pillText,
                  { color: theme.text.secondary },
                  occasion === opt.id && { color: theme.background },
                ]}>
                  {opt.label.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* TIER 1 — Primary CTA: Burgundy fill = design system action color */}
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
            onPress={handleAnalyzeOutfit}
            activeOpacity={0.85}
          >
            <View style={styles.btnInner}>
              <SparkleIcon size={20} color={theme.white} style={{ marginRight: 8 }} />
              <Text style={[styles.primaryBtnText, { color: theme.white }]}>
                {t('camera.preview.analyzeButton').toUpperCase()}
              </Text>
            </View>
            <View style={[styles.quota, { borderColor: 'rgba(255,255,255,0.35)' }]}>
              <Text style={[styles.quotaText, { color: theme.white }]}>{detailedLeft}</Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* TIER 2 — Mauve pale fill: visible but clearly subordinate */}
        <TouchableOpacity
          style={[styles.ghostBtn, { backgroundColor: theme.primaryPale, borderColor: theme.primary }]}
          onPress={handleQuickScore}
          activeOpacity={0.7}
        >
          <View style={styles.btnInner}>
            <SparkleIcon size={20} color={theme.primary} style={{ marginRight: 8 }} />
            <Text style={[styles.ghostBtnText, { color: theme.primary }]}>
              {t('camera.preview.quickScoreButton').toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.ghostQuota, { color: theme.text.secondary }]}>{quickLeft}</Text>
        </TouchableOpacity>

        {/* TIER 3 — Utility link: different mode, not a CTA */}
        <TouchableOpacity
          style={styles.utilityRow}
          activeOpacity={0.6}
          onPress={async () => {
            const token = useAuthStore.getState().token;
            if (!token) {
              Alert.alert(t('camera.errors.authRequired'), t('camera.errors.loginToChat'), [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('camera.errors.logIn'), onPress: () => navigation.navigate(SCREENS.LOGIN) },
              ]);
              return;
            }
            try {
              const base64 = await FileSystem.readAsStringAsync(photoUri, {
                encoding: FileSystem.EncodingType.Base64,
              });
              setPhotoBase64(base64);
              setChatModalVisible(true);
            } catch (e) {
              Alert.alert(t('common.error'), t('camera.errors.chatLoadFailed'));
            }
          }}
        >
          <MessageCircleIcon size={19} color={theme.primary} style={{ marginRight: 6 }} />
          <Text style={[styles.utilityText, { color: theme.primary }]}>
            {t('camera.preview.talkToMirrorButton')}
          </Text>
        </TouchableOpacity>

        {/* TIER 4 — Escape: plain text, minimal footprint */}
        <TouchableOpacity style={styles.escapeRow} onPress={handleRetakePhoto} activeOpacity={0.5}>
          <Text style={[styles.escapeText, { color: theme.text.secondary }]}>
            {t('camera.preview.retakeButton').toUpperCase()}
          </Text>
        </TouchableOpacity>

      </ScrollView>

      {/* Mirror chat modal — photo preview mode (no outfit_id) */}
      <AIChatModal
        visible={chatModalVisible}
        onClose={() => setChatModalVisible(false)}
        photoBase64={photoBase64}
        photoUri={photoUri}
        onAnalyse={handleQuickScore}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  // ── Hero ──────────────────────────────────────────────────
  hero: {
    width: '100%',
    height: IMAGE_HEIGHT,
    backgroundColor: '#000',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroPlaceholderText: {
    fontSize: 14,
    fontWeight: '300',
    letterSpacing: 1,
  },

  // ── Controls sheet ────────────────────────────────────────
  sheet: {
    flex: 1,
  },
  sheetInner: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 40,
  },

  // ── Occasion + primary CTA group ─────────────────────────
  primaryGroup: {
    marginBottom: 12,
  },
  groupLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginBottom: 12,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  pill: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillActive: {
  },
  pillText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  pillTextActive: {
    fontWeight: '800',
  },

  // ── Tier 1: Primary CTA ───────────────────────────────────
  primaryBtn: {
    height: 58,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  btnInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  quota: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  quotaText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },

  // ── Tier 2: Mauve pale ────────────────────────────────────
  ghostBtn: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    backgroundColor: 'transparent',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 28,
  },
  ghostBtnText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 1,
  },
  ghostQuota: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 1,
  },

  // ── Tier 3: Utility link ──────────────────────────────────
  utilityRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 14,
    marginBottom: 4,
  },
  utilityText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.5,
  },

  // ── Tier 4: Escape ────────────────────────────────────────
  escapeRow: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  escapeText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
});

export default PhotoPreviewScreen;
