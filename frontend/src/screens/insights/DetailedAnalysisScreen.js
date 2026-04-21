import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  Image,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { captureRef } from 'react-native-view-shot';
import RNShare from 'react-native-share';
import outfitApi from '../../api/outfitApi';
import analyzeApi from '../../api/analyzeApi';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { AppHeader } from '../../components';
import ErrorBoundary from '../../components/ErrorBoundary';
import OverallImpressionCard from '../../components/OverallImpressionCard';
import SuggestionsSection from '../../components/SuggestionsSection';
import ColorPaletteDisplay from '../../components/ColorPaletteDisplay';
import OccasionScoreList from '../../components/OccasionScoreList';
import ScoreProgressBar from '../../components/ScoreProgressBar';
import QuotaExceededState from '../../components/QuotaExceededState';
import ShareCard from '../../components/ShareCard';

const DetailedAnalysisScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { result, imageUri, mmfashionContext, error: routeError } = route.params || {};
  const handleRetry = () => navigation.replace(SCREENS.DETAILED_ANALYSIS_LOADING, { imageUri, mmfashionContext });
  const { user } = useAuthStore();
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareCardRef = useRef();

  const handleSaveToLookbook = async () => {
    setSaving(true);
    try {
      const analysis = result?.results?.analysis || result?.analysis || {};
      const overallImp = analysis.overall_impression || {};
      const styleBreak = analysis.style_breakdown || {};
      const palette = analysis.color_analysis?.palette || {};
      const suggestions = (analysis.suggestions || []).map(s => s.suggestion || s);
      // Include colors with hex codes so the lookbook can show swatches
      const paletteColors = (palette.colors || []).map(c =>
        c.hex ? { name: c.name, hex: c.hex } : c.name
      );
      await outfitApi.saveToLookbook({
        image_url: imageUri,
        style: styleBreak.primary_category || 'Detailed Analysis',
        style_elements: styleBreak.style_elements || [],
        colors: { secondary: paletteColors },
        suggestions,
        overall_score: overallImp.vibe_score || null,
        overall_impression: overallImp.text || null,
        overall_tone: overallImp.tone || [],
        occasions_suited: analysis.occasions_suited || [],
        feature_type: 'detailed_analysis',
      });
      Alert.alert(t('analysis.detailed.saved'), t('analysis.detailed.savedBody'), [
        { text: t('analysis.detailed.viewLookbook'), onPress: () => navigation.navigate('Lookbook') },
        { text: t('common.ok'), style: 'cancel' },
      ]);
    } catch {
      Alert.alert(t('common.error'), t('analysis.detailed.errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const buildShareText = (a) => {
    const score = a.overall_impression?.vibe_score != null
      ? a.overall_impression.vibe_score
      : null;

    const quote = a.overall_impression?.text || '';

    const styleCategory = a.style_breakdown?.primary_category;
    const occasion = (a.occasions_suited || [])[0];
    const tones = (a.overall_impression?.tone || []).slice(0, 2).filter(Boolean);

    const hashtagSources = [
      styleCategory,
      occasion,
      ...(a.style_breakdown?.style_elements || []).slice(0, 2),
      ...tones,
    ];
    const hashtags = hashtagSources
      .filter(Boolean)
      .map(s => `#${String(s).replace(/\s+/g, '')}`)
      .concat(['#OOTD', '#MagicMirror', '#FashionAI'])
      .slice(0, 8)
      .join(' ');

    let text = score != null ? `✨ Outfit rated ${score}/10` : '✨ Outfit of the day';
    if (quote) text += `\n\nToday's my outfit ${quote}`;
    text += `\n\n${hashtags}`;
    return text;
  };

  const buildCaptionPayload = (a) => ({
    score: a?.overall_impression?.vibe_score ?? null,
    style_category: a?.style_breakdown?.primary_category ?? null,
    occasion: (() => {
      const occ = (a?.occasions_suited || [])[0];
      return typeof occ === 'string' ? occ : occ?.name ?? null;
    })(),
    impression_text: a?.overall_impression?.text ?? null,
    style_elements: (a?.style_breakdown?.style_elements || []).slice(0, 3),
    tones: (a?.overall_impression?.tone || []).slice(0, 2),
    aesthetic_keywords: (a?.style_breakdown?.aesthetic_keywords || []).slice(0, 3),
  });

  const handleShare = async () => {
    try {
      setSharing(true);
      const uri = await captureRef(shareCardRef, { format: 'png', quality: 0.9 });
      let text;
      try {
        const result = await analyzeApi.generateCaption(buildCaptionPayload(analysis));
        text = result.caption;
      } catch {
        text = buildShareText(analysis);
      }
      await RNShare.open({ url: uri, message: text, type: 'image/png' });
    } catch (e) {
      // user dismissed or share failed — non-critical
    } finally {
      setSharing(false);
    }
  };

  // ─── Quota exceeded (429 passed via error param) ───────────────────────────
  const is429 = routeError?.response?.status === 429;
  if (is429) {
    const detail = routeError?.response?.data?.detail || {};
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />
          <QuotaExceededState
            featureName={t('analysis.detailed.featureName')}
            resetDate={detail.reset_date || null}
            onUpgrade={() => navigation.navigate(SCREENS.SUBSCRIPTION)}
          />
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  // ─── Generic error ─────────────────────────────────────────────────────────
  if (routeError && !result) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />
          <View style={styles.centered}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>{t('analysis.detailed.errors.analysisFailed')}</Text>
            <Text style={styles.errorSubtext}>
              {routeError?.message || t('analysis.detailed.errors.somethingWrong')}
            </Text>
            <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
              <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  const analysis = result?.analysis || result?.results?.analysis || result?.results || {};

  // Create outfit object for ShareCard from detailed analysis
  const outfitForShare = {
    image_url: imageUri,
    title: analysis.style_breakdown?.primary_category || 'Detailed Analysis',
    style: analysis.style_breakdown,
    colors: {
      primary: analysis.color_analysis?.palette?.colors?.[0]?.name || 'Unknown',
      primaryHex: analysis.color_analysis?.palette?.colors?.[0]?.hex,
      secondary: (analysis.color_analysis?.palette?.colors || []).slice(1).map(c => c.name),
      secondaryHex: (analysis.color_analysis?.palette?.colors || []).slice(1).map(c => c.hex),
    },
    quick_score_results: {
      quick_insights: [
        analysis.overall_impression?.text,
        ...(analysis.fit_proportion?.analysis ? [analysis.fit_proportion.analysis] : []),
      ].filter(Boolean),
    },
    occasion: analysis.occasions_suited?.[0],
    overall_score: analysis.overall_impression?.vibe_score ? (analysis.overall_impression.vibe_score * 10) : null,
  };

  // If analysis has no useful data (Claude call failed silently), treat as error
  const hasAnalysisData = !!(analysis.overall_impression || analysis.style_breakdown || analysis.suggestions);
  if (!hasAnalysisData && !routeError) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />
          <View style={styles.centered}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>{t('analysis.detailed.errors.unavailable')}</Text>
            <Text style={styles.errorSubtext}>
              {t('analysis.detailed.errors.aiUnavailable')}
            </Text>
            <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
              <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  const overallImpression = analysis.overall_impression || {};
  const styleBreakdown    = analysis.style_breakdown    || {};
  const colorAnalysis     = analysis.color_analysis     || {};
  const fitProportion     = analysis.fit_proportion     || {};
  const trendAlignment    = analysis.trend_alignment    || {};
  const suggestions       = analysis.suggestions        || [];
  const occasions         = analysis.occasions_suited   || [];

  const colorTheory  = colorAnalysis.color_theory  || {};
  const palette      = colorAnalysis.palette        || {};
  const psychology   = colorAnalysis.psychology     || {};

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── Model badge ── */}
          {result?.model_used && (
            <View style={styles.modelBadge}>
              <Text style={styles.modelBadgeText}>✨ {result.model_used}</Text>
              {result.processing_time_ms && (
                <Text style={styles.modelBadgeTime}>{(result.processing_time_ms / 1000).toFixed(1)}s</Text>
              )}
            </View>
          )}

          {/* ── Photo thumbnail + save/share ── */}
          {imageUri && (
            <View style={styles.thumbnailCard}>
              <Image source={{ uri: imageUri }} style={styles.thumbnail} resizeMode="cover" />
              <View style={styles.buttonRow}>
                <TouchableOpacity
                  style={[styles.btn, styles.saveBtnStyle, (saving || sharing) && styles.btnDisabled]}
                  onPress={handleSaveToLookbook}
                  disabled={saving || sharing}
                >
                  <Text style={styles.btnText}>
                    {saving ? t('common.saving') : t('analysis.detailed.save')}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.shareBtnStyle, (saving || sharing) && styles.btnDisabled]}
                  onPress={handleShare}
                  disabled={saving || sharing}
                >
                  <Text style={styles.btnText}>
                    {sharing ? t('common.sharing') : t('analysis.detailed.share')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ── Overall Impression ── */}
          <OverallImpressionCard
            text={overallImpression.text}
            tone={overallImpression.tone || []}
            vibeScore={overallImpression.vibe_score}
          />

          {/* ── Style Breakdown ── */}
          {styleBreakdown.primary_category && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('analysis.detailed.styleBreakdown')}</Text>
              <View style={styles.categoryChip}>
                <Text style={styles.categoryText}>{styleBreakdown.primary_category}</Text>
              </View>
              {(styleBreakdown.style_elements || []).map((el, i) => (
                <View key={i} style={styles.bulletRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={styles.bulletText}>{el}</Text>
                </View>
              ))}
              {styleBreakdown.aesthetic_keywords?.length > 0 && (
                <View style={styles.keywordRow}>
                  {styleBreakdown.aesthetic_keywords.map((kw, i) => (
                    <View key={i} style={styles.keywordChip}>
                      <Text style={styles.keywordText}>{kw}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* ── Color Analysis ── */}
          {(palette.colors?.length > 0 || colorAnalysis.colors?.length > 0) && (
            <ColorPaletteDisplay
              colors={palette.colors || colorAnalysis.colors || []}
              scheme={colorTheory.scheme}
              explanation={colorTheory.explanation}
              psychology={psychology}
            />
          )}

          {/* ── Fit & Proportion ── */}
          {fitProportion.silhouette && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('analysis.detailed.fitProportion')}</Text>
              <View style={styles.categoryChip}>
                <Text style={styles.categoryText}>{fitProportion.silhouette}</Text>
              </View>
              {fitProportion.analysis ? (
                <Text style={styles.bodyText}>{fitProportion.analysis}</Text>
              ) : null}
            </View>
          )}

          {/* ── Trend Alignment ── */}
          {(trendAlignment.fashion_forward_score || trendAlignment.longevity_score) && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{t('analysis.detailed.trendAlignment')}</Text>
              {trendAlignment.fashion_forward_score != null && (
                <ScoreProgressBar
                  label={t('analysis.detailed.fashionForward')}
                  score={trendAlignment.fashion_forward_score}
                  color={COLORS.accent}
                  animated
                />
              )}
              {trendAlignment.longevity_score != null && (
                <ScoreProgressBar
                  label={t('analysis.detailed.timelessness')}
                  score={trendAlignment.longevity_score}
                  color={COLORS.deepTeal}
                  animated
                />
              )}
              {(trendAlignment.timeless_elements || []).map((el, i) => (
                <View key={i} style={styles.bulletRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={styles.bulletText}>{el}</Text>
                </View>
              ))}
            </View>
          )}

          {/* ── Suggestions ── */}
          {suggestions.length > 0 && (
            <SuggestionsSection suggestions={suggestions} />
          )}

          {/* ── Occasions ── */}
          {occasions.length > 0 && (
            <OccasionScoreList occasions={occasions} />
          )}

        </ScrollView>

        {/* Off-screen share card — captured by view-shot on share tap */}
        {imageUri && (
          <View style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}>
            <ShareCard ref={shareCardRef} outfit={outfitForShare} />
          </View>
        )}
      </SafeAreaView>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: COLORS.background || '#FFFFFF' },
  centered:     { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  content:      { padding: 16, paddingBottom: 48 },
  modelBadge:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modelBadgeText: { fontSize: 12, color: COLORS.text?.secondary || '#757575', fontWeight: '500' },
  modelBadgeTime: { fontSize: 12, color: COLORS.text?.secondary || '#757575' },
  card:         { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  cardTitle:    { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 12 },
  categoryChip: { alignSelf: 'flex-start', backgroundColor: COLORS.primary + '22' || '#FFE4E0', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, marginBottom: 12 },
  categoryText: { fontSize: 13, fontWeight: '600', color: COLORS.primary || '#FF8370' },
  bulletRow:    { flexDirection: 'row', marginBottom: 6 },
  bullet:       { fontSize: 14, color: COLORS.primary || '#FF8370', marginRight: 8 },
  bulletText:   { flex: 1, fontSize: 13, color: COLORS.text?.primary || '#333333', lineHeight: 19 },
  keywordRow:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  keywordChip:  { backgroundColor: '#F0F0F0', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  keywordText:  { fontSize: 12, color: COLORS.text?.secondary || '#757575', textTransform: 'capitalize' },
  bodyText:     { fontSize: 13, color: COLORS.text?.secondary || '#757575', lineHeight: 19 },
  errorIcon:       { fontSize: 48, marginBottom: 16 },
  errorTitle:      { fontSize: 18, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 8 },
  errorSubtext:    { fontSize: 14, color: COLORS.text?.secondary || '#757575', textAlign: 'center', marginBottom: 24 },
  retryButton:     { backgroundColor: COLORS.primary || '#FF8370', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 20 },
  retryButtonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
  thumbnailCard:   { backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden', marginBottom: 12, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  thumbnail:       { width: '100%', height: 260 },
  buttonRow:       { flexDirection: 'row', gap: 10, padding: 12 },
  btn:             { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  saveBtnStyle:    { backgroundColor: COLORS.deepTeal || '#006D77' },
  shareBtnStyle:   { backgroundColor: COLORS.primary || '#FF8370', borderWidth: 1.5, borderColor: (COLORS.primary || '#FF8370') + '40' },
  btnDisabled:     { opacity: 0.6 },
  btnText:         { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});

export default DetailedAnalysisScreen;
