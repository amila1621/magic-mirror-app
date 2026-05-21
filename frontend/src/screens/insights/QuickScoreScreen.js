import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  SafeAreaView,
  Image,
  TouchableOpacity,
  Alert,
  Animated,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import outfitApi from '../../api/outfitApi';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { AppHeader } from '../../components';
import ErrorBoundary from '../../components/ErrorBoundary';
import ScoreProgressBar from '../../components/ScoreProgressBar';
import DetectedItemBadge from '../../components/DetectedItemBadge';
import UpgradePromptBanner from '../../components/UpgradePromptBanner';
import QuotaStatusBar from '../../components/QuotaStatusBar';
import QuotaExceededState from '../../components/QuotaExceededState';
import multiAIAnalysisApi from '../../api/multiAIAnalysisApi';
import * as FileSystem from 'expo-file-system';
import useWardrobeImageStore from '../../store/zustand/wardrobeImageStore';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { sanitizeError } from '../../utils/errorUtils';
import ThinkIcon from '../../components/icons/ThinkIcon';
import fashionTipsApi from '../../api/fashionTipsApi';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PushPermissionModal from '../../components/PushPermissionModal';
import notificationService from '../../services/notificationService';
import userApi from '../../api/userApi';

const FALLBACK_MESSAGES = [
  'Analyzing your outfit...',
  'Scanning style elements...',
  'Detecting colors and patterns...',
  'Calculating your score...',
  'Almost done...',
];

const QuickScoreScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const { imageUri } = route.params || {};
  const { user } = useAuthStore();
  const isPremium = user?.is_premium || false;

  const [loading, setLoading]               = useState(false);
  const [result, setResult]                 = useState(null);
  const [error, setError]                   = useState(null);
  const [quotaInfo, setQuotaInfo]           = useState(null);
  const [quotaExceeded, setQuotaExceeded]   = useState(null);
  const [saving, setSaving]                 = useState(false);
  const [tips, setTips] = useState([]);
  const [tipsReady, setTipsReady] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const abortRef = useRef(null);
  const tipsAbortRef = useRef(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const [msgIndex, setMsgIndex] = useState(0);
  const saveImages = useWardrobeImageStore(state => state.saveImages);

  useEffect(() => {
    fetchQuotaStatus();
    if (imageUri) runQuickScore();
  }, [imageUri]);

  // Fetch fashion tips from backend, fall back to hardcoded messages
  useEffect(() => {
    const tipsController = new AbortController();
    tipsAbortRef.current = tipsController;
    (async () => {
      try {
        const fetched = await fashionTipsApi.getRandomTips('loading', 6, {
          signal: tipsController.signal,
        });
        if (fetched.length > 0 && !tipsController.signal.aborted) {
          setTips(fetched);
        }
      } catch (_) {
        // Fall through to FALLBACK_MESSAGES
      } finally {
        if (!tipsController.signal.aborted) {
          setTipsReady(true);
        }
      }
    })();
    return () => tipsController.abort();
  }, []);

  // Gentle pulse on the cat icon
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.08, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1400, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const displayMessages = tips.length > 0 ? tips : FALLBACK_MESSAGES;

  // Fade-out → change text → fade-in every 4s
  useEffect(() => {
    if (!tipsReady || displayMessages.length === 0) return;
    const interval = setInterval(() => {
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setMsgIndex(i => (i + 1) % displayMessages.length);
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();
      });
    }, 4000);
    return () => clearInterval(interval);
  }, [tipsReady, displayMessages.length, fadeAnim]);

  // Reset message index when display messages change (tips loaded)
  useEffect(() => {
    setMsgIndex(0);
  }, [displayMessages]);

  const fetchQuotaStatus = async () => {
    try {
      const res = await multiAIAnalysisApi.getQuotaStatus();
      const raw = res?.data || res;
      // Backend returns quotas as an array — normalize to object keyed by feature_type
      if (Array.isArray(raw?.quotas)) {
        const quotaMap = {};
        raw.quotas.forEach(q => {
          quotaMap[q.feature_type] = {
            used: q.used_count,
            limit: q.quota_limit,
            remaining: q.remaining,
            reset_period: q.reset_period,
            can_use: q.can_use,
          };
        });
        setQuotaInfo({ ...raw, quotas: quotaMap });
      } else {
        setQuotaInfo(raw);
      }
    } catch (_) {
      // non-critical — fail silently
    }
  };

  const runQuickScore = async () => {
    if (!imageUri) return;
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      setLoading(true);
      setError(null);
      setQuotaExceeded(null);
      const ts = Date.now();
      const res = await multiAIAnalysisApi.quickScore(imageUri, { signal: controller.signal });
      setResult(res?.data || res);
      // Show push permission prompt once after first successful analysis
      AsyncStorage.getItem('push_prompt_shown').then(shown => {
        if (!shown) setShowPushPrompt(true);
      }).catch(() => {});
      // Save image locally so Top Rated card can show it
      try {
        const dir = `${FileSystem.documentDirectory}wardrobe/`;
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
        const dest = `${dir}${ts}.jpg`;
        await FileSystem.copyAsync({ from: imageUri, to: dest });
        saveImages([], dest, ts);
      } catch (_) {}
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.name === 'AbortError') return;
      if (err.response?.status === 429) {
        const detail = err.response.data?.detail || err.response.data;
        setQuotaExceeded({
          resetDate: detail?.reset_date || null,
          feature: 'quick score',
        });
      } else {
        setError(t('analysis.quickScore.errors.analysisFailed'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGetDetailed = () => {
    navigation.navigate(SCREENS.DETAILED_ANALYSIS_LOADING, {
      imageUri,
      mmfashionContext: result,
    });
  };

  const handleUpgrade = () => navigation.navigate(SCREENS.SUBSCRIPTION);

  const handleSaveToLookbook = async () => {
    setSaving(true);
    try {
      const data = result?.results || result || {};
      const scores = data?.scores || {};
      const suggestions = data?.quick_insights || [];
      await outfitApi.saveToLookbook({
        image_url: imageUri,
        style: 'Quick Score',
        colors: { secondary: [] },
        suggestions,
        overall_score: scores.overall?.value,
      });
      Alert.alert(t('analysis.quickScore.saved'), t('analysis.quickScore.savedBody'), [
        { text: t('analysis.quickScore.viewLookbook'), onPress: () => navigation.navigate('Lookbook') },
        { text: t('common.ok'), style: 'cancel' },
      ]);
    } catch {
      Alert.alert(t('common.error'), t('analysis.quickScore.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (abortRef.current) abortRef.current.abort();
    if (tipsAbortRef.current) tipsAbortRef.current.abort();
    navigation.goBack();
  };

  // ─── Loading ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: theme.background }]}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <ThinkIcon size={90} />
        </Animated.View>
        {tipsReady && (
          <Animated.Text style={[styles.tipText, { opacity: fadeAnim, color: theme.text.primary }]}>
            {displayMessages[msgIndex]}
          </Animated.Text>
        )}
        <Text style={[styles.loadingText, { color: theme.text.secondary }]}>
          {t('analysis.quickScore.scoring')}
        </Text>
        <TouchableOpacity style={[styles.cancelButton, {
          backgroundColor: theme.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)',
        }]} onPress={handleCancel}>
          <MaterialCommunityIcons name="close" size={20} color={theme.text.secondary} />
          <Text style={[styles.cancelText, { color: theme.text.secondary }]}>
            {t('analysis.quickScore.cancel').toUpperCase()}
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ─── Quota exceeded ────────────────────────────────────────────────────────
  if (quotaExceeded) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.quickScore.title')} onBackPress={() => navigation.goBack()} />
          <QuotaExceededState
            featureName={t('analysis.quickScore.featureName')}
            resetDate={quotaExceeded.resetDate}
            onUpgrade={handleUpgrade}
          />
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  const data    = result?.results || result || {};
  const scores  = data?.scores || {};
  const overall = scores.overall || {};
  const items   = data?.detected_items || [];
  const insights = data?.quick_insights || [];
  const upgradePrompt = data?.upgrade_prompt || {};
  const detailedQuota = quotaInfo?.quotas?.detailed_analysis;

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  return (
    <ErrorBoundary>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader title={t('analysis.quickScore.title')} onBackPress={() => navigation.goBack()} />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {error && (
            <View style={[styles.errorContainer, {
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: '#FF3B30',
              backgroundColor: 'rgba(255,59,48,0.06)',
            }]}>
              <Text style={styles.error}>{error}</Text>
              <TouchableOpacity style={[styles.retryButton, { borderWidth: 1, borderColor: theme.text.primary }]} onPress={runQuickScore}>
                <Text style={[styles.retryButtonText, { color: theme.text.primary }]}>
                  {t('common.retry').toUpperCase()}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── Photo thumbnail ── */}
          {imageUri && (
            <View style={[styles.thumbnailCard, {
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: hairlineColor,
              backgroundColor: theme.surface,
            }]}>
              <Image source={{ uri: imageUri }} style={styles.thumbnail} resizeMode="cover" />
              {result && (
                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: theme.primary }, saving && styles.saveBtnDisabled]}
                  onPress={handleSaveToLookbook}
                  disabled={saving}
                >
                  <Text style={[styles.saveBtnText, { color: theme.white }]}>
                    {(saving ? t('common.saving') : t('analysis.quickScore.saveToLookbook')).toUpperCase()}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {result && (
            <>
              {/* ── Overall Score ── */}
              <View style={[styles.card, {
                backgroundColor: theme.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: hairlineColor,
              }]}>
                <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>
                  {t('analysis.quickScore.overallScore').toUpperCase()}
                </Text>
                <View style={styles.overallRow}>
                  <Text style={[styles.overallScore, { color: theme.text.primary }]}>
                    {Number(overall.value || 0).toFixed(1)}
                    <Text style={[styles.overallMax, { color: theme.text.secondary }]}> {t('analysis.quickScore.outOf10')}</Text>
                  </Text>
                  {overall.percentile != null && (
                    <Text style={[styles.percentile, { color: theme.text.secondary }]}>
                      {t('analysis.quickScore.betterThan', { percentile: overall.percentile })}
                    </Text>
                  )}
                </View>
                <ScoreProgressBar
                  score={overall.value || 0}
                  color={theme.primary}
                  animated
                  showValue={false}
                />
              </View>

              {/* ── Score Breakdown ── */}
              {(scores.color_harmony || scores.style_cohesion || scores.fit_proportion) && (
                <View style={[styles.card, {
                  backgroundColor: theme.surface,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: hairlineColor,
                }]}>
                  <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>
                    {t('analysis.quickScore.breakdown').toUpperCase()}
                  </Text>
                  <ScoreProgressBar
                    label={t('analysis.quickScore.colorHarmony')}
                    score={scores.color_harmony?.value || 0}
                    color={COLORS.success}
                    animated
                  />
                  <ScoreProgressBar
                    label={t('analysis.quickScore.styleMatch')}
                    score={scores.style_cohesion?.value || 0}
                    color={COLORS.deepTeal}
                    animated
                  />
                  <ScoreProgressBar
                    label={t('analysis.quickScore.fitProportion')}
                    score={scores.fit_proportion?.value || 0}
                    color={theme.primary}
                    animated
                  />
                </View>
              )}

              {/* ── Detected Items ── */}
              {items.length > 0 && (
                <View style={[styles.card, {
                  backgroundColor: theme.surface,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: hairlineColor,
                }]}>
                  <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>
                    {t('analysis.quickScore.detectedItems', { count: items.length }).toUpperCase()}
                  </Text>
                  {items.map((item, i) => (
                    <DetectedItemBadge
                      key={i}
                      category={item.category}
                      type={item.type}
                      color={item.color}
                      confidence={item.confidence}
                    />
                  ))}
                </View>
              )}

              {/* ── Quick Tips ── */}
              {insights.length > 0 && (
                <View style={[styles.card, {
                  backgroundColor: theme.surface,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: hairlineColor,
                }]}>
                  <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>
                    {t('analysis.quickScore.quickTips').toUpperCase()}
                  </Text>
                  {insights.map((tip, i) => (
                    <View key={i} style={styles.tipRow}>
                      <Text style={[styles.tipBullet, { color: theme.primary }]}>•</Text>
                      <Text style={[E.bodySmall, { color: theme.text.primary }]}>{tip}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* ── Quota status ── */}
              {detailedQuota && (
                <QuotaStatusBar
                  featureType="detailed_analysis"
                  used={detailedQuota.used}
                  limit={detailedQuota.limit}
                  resetPeriod={detailedQuota.reset_period}
                  isPremium={isPremium}
                  style={styles.quotaBar}
                />
              )}

              {/* ── Upgrade prompt ── */}
              <UpgradePromptBanner
                remainingCount={detailedQuota?.remaining ?? upgradePrompt.remaining_free_analyses ?? 3}
                isPremium={isPremium}
                onPressDetailed={handleGetDetailed}
                onPressUpgrade={handleUpgrade}
              />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
      <PushPermissionModal
        visible={showPushPrompt}
        onEnable={() => handleEnablePushNotifications(setShowPushPrompt)}
        onDismiss={() => handleDismissPushPrompt(setShowPushPrompt)}
      />
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container:    { flex: 1 },
  centered:     { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content:      { padding: 16, paddingBottom: 40 },
  loadingText:  { marginTop: 14, fontSize: 9, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  errorContainer: { alignItems: 'center', marginVertical: 16, padding: 16 },
  error:        { color: '#FF3B30', textAlign: 'center', fontSize: 13, marginBottom: 12, letterSpacing: 0.3 },
  retryButton:  { paddingHorizontal: 24, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  retryButtonText: { fontWeight: '800', fontSize: 9, letterSpacing: 2.5 },
  card:         { padding: 18, marginBottom: 2 },
  cardTitle:    { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, marginBottom: 14 },
  overallRow:   { alignItems: 'center', marginBottom: 14 },
  overallScore: { fontSize: 64, fontWeight: '200', letterSpacing: -2, lineHeight: 68 },
  overallMax:   { fontSize: 18, fontWeight: '300', letterSpacing: 1 },
  percentile:   { fontSize: 11, letterSpacing: 1, marginTop: 4 },
  tipRow:       { flexDirection: 'row', marginBottom: 6 },
  tipBullet:    { fontSize: 14, marginRight: 8, marginTop: 1 },
  tipText: {
    fontSize: 16,
    fontWeight: '300',
    letterSpacing: 1,
    textAlign: 'center',
    marginTop: 28,
    marginBottom: 10,
    paddingHorizontal: 32,
  },
  QuicktipText: {
    textAlign: 'left',
    lineHeight: 20,
    flex: 1,
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    marginTop: 32,
  },
  cancelText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    marginLeft: 8,
  },
  quotaBar:     { marginVertical: 4 },
  thumbnailCard:   { overflow: 'hidden', marginBottom: 2 },
  thumbnail:       { width: '100%', height: 220 },
  saveBtn:         { margin: 12, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText:     { fontWeight: '800', fontSize: 9, letterSpacing: 2.5 },
});

async function handleEnablePushNotifications(setShowPushPrompt) {
  setShowPushPrompt(false);
  await AsyncStorage.setItem('push_prompt_shown', 'true').catch(() => {});
  try {
    const token = await notificationService.registerForPushNotificationsAsync();
    if (token) await userApi.updatePushToken(token);
  } catch (_) {}
}

async function handleDismissPushPrompt(setShowPushPrompt) {
  setShowPushPrompt(false);
  await AsyncStorage.setItem('push_prompt_shown', 'true').catch(() => {});
}

export default QuickScoreScreen;
