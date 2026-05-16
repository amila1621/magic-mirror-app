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

const FALLBACK_MESSAGES = [
  'Analyzing your outfit...',
  'Scanning style elements...',
  'Detecting colors and patterns...',
  'Calculating your score...',
  'Almost done...',
];

const QuickScoreScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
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
      <SafeAreaView style={styles.centered}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <ThinkIcon size={90} />
        </Animated.View>
        {tipsReady && (
          <Animated.Text style={[styles.tipText, { opacity: fadeAnim }]}>
            {displayMessages[msgIndex]}
          </Animated.Text>
        )}
        <Text style={styles.loadingText}>{t('analysis.quickScore.scoring')}</Text>
        <TouchableOpacity style={styles.cancelButton} onPress={handleCancel}>
          <MaterialCommunityIcons name="close" size={20} color={COLORS.text?.secondary || '#757575'} />
          <Text style={styles.cancelText}>{t('analysis.quickScore.cancel')}</Text>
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

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        <AppHeader title={t('analysis.quickScore.title')} onBackPress={() => navigation.goBack()} />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {error && (
            <View style={styles.errorContainer}>
              <Text style={styles.error}>{error}</Text>
              <TouchableOpacity style={styles.retryButton} onPress={runQuickScore}>
                <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── Photo thumbnail ── */}
          {imageUri && (
            <View style={styles.thumbnailCard}>
              <Image source={{ uri: imageUri }} style={styles.thumbnail} resizeMode="cover" />
              {result && (
                <TouchableOpacity
                  style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
                  onPress={handleSaveToLookbook}
                  disabled={saving}
                >
                  <Text style={styles.saveBtnText}>
                    {saving ? t('common.saving') : t('analysis.quickScore.saveToLookbook')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {result && (
            <>
              {/* ── Overall Score ── */}
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{t('analysis.quickScore.overallScore')}</Text>
                <View style={styles.overallRow}>
                  <Text style={styles.overallScore}>
                    {Number(overall.value || 0).toFixed(1)}
                    <Text style={styles.overallMax}> {t('analysis.quickScore.outOf10')}</Text>
                  </Text>
                  {overall.percentile != null && (
                    <Text style={styles.percentile}>
                      {t('analysis.quickScore.betterThan', { percentile: overall.percentile })}
                    </Text>
                  )}
                </View>
                <ScoreProgressBar
                  score={overall.value || 0}
                  color={COLORS.primary}
                  animated
                  showValue={false}
                />
              </View>

              {/* ── Score Breakdown ── */}
              {(scores.color_harmony || scores.style_cohesion || scores.fit_proportion) && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t('analysis.quickScore.breakdown')}</Text>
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
                    color={COLORS.accent}
                    animated
                  />
                </View>
              )}

              {/* ── Detected Items ── */}
              {items.length > 0 && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t('analysis.quickScore.detectedItems', { count: items.length })}</Text>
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
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{t('analysis.quickScore.quickTips')}</Text>
                  {insights.map((tip, i) => (
                    <View key={i} style={styles.tipRow}>
                      <Text style={styles.tipBullet}>•</Text>
                      <Text style={styles.QuicktipText}>{tip}</Text>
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
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.background || '#FFFFFF' },
  centered:     { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background || '#FFFFFF' },
  content:      { padding: 16, paddingBottom: 40 },
  loadingText:  { marginTop: 14, fontSize: 15, color: COLORS.text?.secondary || '#757575' },
  errorContainer: { alignItems: 'center', marginVertical: 16 },
  error:        { color: COLORS.error || '#C64B8C', textAlign: 'center', fontSize: 14, marginBottom: 12 },
  retryButton:  { backgroundColor: COLORS.primary || '#FF8370', paddingHorizontal: 24, paddingVertical: 10, borderRadius: 20 },
  retryButtonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  card:         { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  cardTitle:    { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 14 },
  overallRow:   { alignItems: 'center', marginBottom: 14 },
  overallScore: { fontSize: 48, fontWeight: '800', color: COLORS.primary || '#FF8370' },
  overallMax:   { fontSize: 22, fontWeight: '400', color: COLORS.text?.secondary || '#757575' },
  percentile:   { fontSize: 13, color: COLORS.text?.secondary || '#757575', marginTop: 4 },
  tipRow:       { flexDirection: 'row', marginBottom: 6 },
  tipBullet:    { fontSize: 14, color: COLORS.primary || '#FF8370', marginRight: 8, marginTop: 1 },
  tipText: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text?.primary || '#333333',
    textAlign: 'center',
    marginTop: 28,
    marginBottom: 10,
    paddingHorizontal: 32,
  },
  QuicktipText: {
    fontSize: 14,
    fontWeight: '400',
    color: COLORS.text?.primary,
    textAlign: 'left',
   
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    marginTop: 32,
    borderRadius: 12,
    backgroundColor: COLORS.surface || '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border || '#F0E8F0',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.text?.secondary || '#757575',
    marginLeft: 8,
  },
  quotaBar:     { marginVertical: 4 },
  thumbnailCard:   { backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden', marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  thumbnail:       { width: '100%', height: 220 },
  saveBtn:         { margin: 12, backgroundColor: COLORS.deepTeal || '#006D77', borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText:     { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});

export default QuickScoreScreen;
