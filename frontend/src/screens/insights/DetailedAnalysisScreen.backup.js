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
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AppHeader } from '../../components';
import ErrorBoundary from '../../components/ErrorBoundary';
import SuggestionsSection from '../../components/SuggestionsSection';
import ColorPaletteDisplay from '../../components/ColorPaletteDisplay';
import OccasionScoreList from '../../components/OccasionScoreList';
import ScoreProgressBar from '../../components/ScoreProgressBar';
import QuotaExceededState from '../../components/QuotaExceededState';
import ShareCard from '../../components/ShareCard';
import ShareableScoreCard from '../../components/analysis/ShareableScoreCard';
import { AIChatModal } from '../../components/chat';
import Svg, { Circle, G } from 'react-native-svg';

const RING_SIZE = 58;
const RING_STROKE = 5;
const RING_R = (RING_SIZE - RING_STROKE) / 2;
const RING_C = RING_SIZE / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_R;

const VolumeRing = ({ value = 0, color, label }) => {
  const filled = RING_CIRCUMFERENCE * Math.min(Math.max(value, 0), 1);
  const gap = RING_CIRCUMFERENCE - filled;
  return (
    <View style={{ alignItems: 'center', gap: 5 }}>
      <Svg width={RING_SIZE} height={RING_SIZE}>
        <G rotation="-90" origin={`${RING_C},${RING_C}`}>
          <Circle cx={RING_C} cy={RING_C} r={RING_R} stroke="#EDE8F0" strokeWidth={RING_STROKE} fill="none" />
          <Circle
            cx={RING_C} cy={RING_C} r={RING_R}
            stroke={color}
            strokeWidth={RING_STROKE}
            fill="none"
            strokeDasharray={`${filled} ${gap}`}
            strokeLinecap="round"
          />
        </G>
      </Svg>
      <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 0.9, color: COLORS.muted }}>{label}</Text>
    </View>
  );
};
import { getLevelFromScore } from '../../utils/styleLevel';

const DetailedAnalysisScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { result, imageUri, mmfashionContext, error: routeError } = route.params || {};
  const handleRetry = () => navigation.replace(SCREENS.DETAILED_ANALYSIS_LOADING, { imageUri, mmfashionContext });
  const { user } = useAuthStore();
  const [saving, setSaving]           = useState(false);
  const [sharing, setSharing]         = useState(false);
  const [showChat, setShowChat]       = useState(false);
  const [sharingScore, setSharingScore] = useState(false);
  const shareCardRef = useRef();
  const scoreCardRef = useRef();

  const handleShareScore = async () => {
    if (!scoreCardRef.current) return;
    setSharingScore(true);
    try {
      await scoreCardRef.current.triggerShare();
    } catch {
      // dismissed or failed — non-critical
    } finally {
      setSharingScore(false);
    }
  };

  const handleSaveToLookbook = async () => {
    setSaving(true);
    try {
      const analysis = result?.results?.analysis || result?.analysis || {};
      const overallImp = analysis.overall_impression || {};
      const styleBreak = analysis.style_breakdown || {};
      const palette = analysis.color_analysis?.palette || {};
      const suggestions = (analysis.suggestions || []).map(s => s.suggestion || s);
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
    const score = a.overall_impression?.vibe_score != null ? a.overall_impression.vibe_score : null;
    const quote = a.overall_impression?.text || '';
    const styleCategory = a.style_breakdown?.primary_category;
    const occasion = (a.occasions_suited || [])[0];
    const tones = (a.overall_impression?.tone || []).slice(0, 2).filter(Boolean);
    const hashtagSources = [styleCategory, occasion, ...(a.style_breakdown?.style_elements || []).slice(0, 2), ...tones];
    const hashtags = hashtagSources
      .filter(Boolean)
      .map(s => `#${String(s).replace(/\s+/g, '')}`)
      .concat(['#OOTD', '#MagicMirror', '#FashionAI'])
      .slice(0, 8)
      .join(' ');
    let text = score != null ? `Outfit rated ${score}/10` : 'Outfit of the day';
    if (quote) text += `\n\n"${quote}"`;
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
        const captionResult = await analyzeApi.generateCaption(buildCaptionPayload(analysis));
        text = captionResult.caption;
      } catch {
        text = buildShareText(analysis);
      }
      await RNShare.open({ url: uri, message: text, type: 'image/png' });
    } catch (e) {
      const dismissed =
        e?.message?.toLowerCase?.().includes('dismiss') ||
        e?.message?.toLowerCase?.().includes('did not share') ||
        e?.error === 'User did not share';
      if (!dismissed) Alert.alert('Share Failed', 'Could not share your outfit. Please try again.');
    } finally {
      setSharing(false);
    }
  };

  // ─── Error states ──────────────────────────────────────────────────────────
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

  if (routeError && !result) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />
          <View style={styles.centered}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>{t('analysis.detailed.errors.analysisFailed')}</Text>
            <Text style={styles.errorSubtext}>{routeError?.message || t('analysis.detailed.errors.somethingWrong')}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
              <Text style={styles.retryButtonText}>{t('common.retry')}</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </ErrorBoundary>
    );
  }

  const analysis        = result?.analysis || result?.results?.analysis || result?.results || {};
  const level           = getLevelFromScore(analysis.overall_impression?.vibe_score ?? 0);

  const hasAnalysisData = !!(analysis.overall_impression || analysis.style_breakdown || analysis.suggestions);
  if (!hasAnalysisData && !routeError) {
    return (
      <ErrorBoundary>
        <SafeAreaView style={styles.container}>
          <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />
          <View style={styles.centered}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorTitle}>{t('analysis.detailed.errors.unavailable')}</Text>
            <Text style={styles.errorSubtext}>{t('analysis.detailed.errors.aiUnavailable')}</Text>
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
  const fitTop            = fitProportion.top_descriptor    || null;
  const fitBottom         = fitProportion.bottom_descriptor || null;
  const fitTopVol         = fitProportion.top_volume    != null ? Math.min(Math.max(fitProportion.top_volume, 0), 1)    : null;
  const fitBottomVol      = fitProportion.bottom_volume != null ? Math.min(Math.max(fitProportion.bottom_volume, 0), 1) : null;
  const fitBalance        = fitProportion.balance       || null;
  const fitHighlights     = fitProportion.fit_highlights || [];
  const fitWatch          = fitProportion.fit_watch      || null;
  const fitLengthNotes    = fitProportion.length_notes   || null;
  const trendAlignment    = analysis.trend_alignment    || {};
  const suggestions       = analysis.suggestions        || [];
  const occasions         = analysis.occasions_suited   || [];
  const colorTheory       = colorAnalysis.color_theory  || {};
  const palette           = colorAnalysis.palette        || {};
  const psychology        = colorAnalysis.psychology     || {};
  const tones             = (overallImpression.tone || []).slice(0, 3);

  const outfitForShare = {
    image_url: imageUri,
    title: styleBreakdown.primary_category || 'Detailed Analysis',
    style: styleBreakdown,
    colors: {
      primary: palette.colors?.[0]?.name || 'Unknown',
      primaryHex: palette.colors?.[0]?.hex,
      secondary: (palette.colors || []).slice(1).map(c => c.name),
      secondaryHex: (palette.colors || []).slice(1).map(c => c.hex),
    },
    quick_score_results: {
      quick_insights: [
        overallImpression.text,
        ...(fitProportion.analysis ? [fitProportion.analysis] : []),
      ].filter(Boolean),
    },
    occasion: occasions?.[0],
    overall_score: overallImpression.vibe_score ?? null,
  };

  const hasTrend = trendAlignment.fashion_forward_score != null || trendAlignment.longevity_score != null;

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── 1. HERO — image with floating score pill ── */}
          {imageUri && (
            <View style={styles.heroWrap}>
              <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />

              {/* Gradient scrim so score is always readable */}
              <View style={styles.heroScrim} />

              {/* Action icons — top right */}
              <View style={styles.heroActions}>
                <TouchableOpacity
                  style={[styles.heroIconBtn, (saving || sharing) && styles.heroIconBtnDisabled]}
                  onPress={handleSaveToLookbook}
                  disabled={saving || sharing}
                >
                  <MaterialCommunityIcons name={saving ? 'bookmark-check' : 'bookmark-outline'} size={20} color="#FFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.heroIconBtn, (saving || sharing) && styles.heroIconBtnDisabled]}
                  onPress={handleShare}
                  disabled={saving || sharing}
                >
                  <MaterialCommunityIcons name={sharing ? 'check' : 'share-variant-outline'} size={20} color="#FFF" />
                </TouchableOpacity>
              </View>

              
            </View>
          )}

          {/* ── 2. SCORE + IMPRESSION QUOTE + TONE CHIPS ── */}
          <View style={styles.quoteCard}>

            {/* Top row: big score left, model pill + share right */}
            <View style={styles.quoteScoreRow}>
              <View style={styles.quoteScoreLeft}>
                <Text style={styles.heroScoreNum}>
                  {overallImpression.vibe_score != null ? Number(overallImpression.vibe_score).toFixed(1) : '—'}
                </Text>
                <View style={styles.heroScoreSub}>
                  <Text style={styles.heroScoreDenom}>/10</Text>
                  <View style={styles.heroLevelBadge}>
                    <Text style={styles.heroLevelText}>{level.name}</Text>
                  </View>
                </View>
              </View>
              <View style={styles.quoteScoreRight}>
                {result?.model_used && (
                  <View style={styles.modelPill}>
                    <MaterialCommunityIcons name="brain" size={10} color={COLORS.primary} />
                    <Text style={styles.modelPillText}>{result.model_used}</Text>
                  </View>
                )}
                <TouchableOpacity
                  style={[styles.heroShareScoreBtn, sharingScore && { opacity: 0.5 }]}
                  onPress={handleShareScore}
                  disabled={sharingScore}
                >
                  <MaterialCommunityIcons name="share-variant-outline" size={13} color={COLORS.gold} />
                  <Text style={styles.heroShareScoreText}>{sharingScore ? 'Preparing…' : 'Share Score'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Divider */}
            <View style={styles.quoteDivider} />

            {/* Quote */}
            {overallImpression.text ? (
              <Text style={styles.quoteText}>"{overallImpression.text}"</Text>
            ) : null}

            {/* Tone chips */}
            {tones.length > 0 && (
              <View style={styles.toneRow}>
                {tones.map((tone, i) => (
                  <View key={i} style={styles.toneChip}>
                    <Text style={styles.toneChipText}>{tone}</Text>
                  </View>
                ))}
              </View>
            )}

          </View>

         

          {/* ── 4. STYLE + AESTHETIC (left 60%) + TREND SCORES stacked (right 40%) ── */}
          {styleBreakdown.primary_category && (
            <View style={styles.styleRow}>

              {/* Left 60% — style details only */}
              <View style={styles.styleDetailCard}>
                <View style={styles.styleCardHeader}>
                  <MaterialCommunityIcons name="hanger" size={13} color={COLORS.primary} />
                  <Text style={styles.styleCardLabel}>{t('analysis.detailed.styleBreakdown').toUpperCase()}</Text>
                </View>
                <Text style={styles.styleCardCategory}>{styleBreakdown.primary_category}</Text>
                {styleBreakdown.style_elements?.length > 0 && (
                  <View style={styles.styleCardChipRow}>
                    {styleBreakdown.style_elements.slice(0, 4).map((el, i) => (
                      <View key={i} style={styles.styleCardChip}>
                        <Text style={styles.styleCardChipText}>{el}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              {/* Right 40% — 3 editorial stat cards */}
              <View style={styles.trendCol}>

                {/* Aesthetic — dark, gold top border, opacity-cascade keywords */}
                {(styleBreakdown.aesthetic_keywords || []).length > 0 && (
                  <View style={[styles.editorialCard, { borderWidth: 1, borderColor: COLORS.deep + '40' }]}>
                    <Text style={styles.editorialLabel}>AESTHETIC</Text>
                    <View style={styles.editorialKwStack}>
                      {(styleBreakdown.aesthetic_keywords || []).slice(0, 3).map((kw, i) => (
                        <Text
                          key={i}
                          style={[styles.editorialKwLight, { fontSize: 14 - i, opacity: 1 - i * 0.27 }]}
                          numberOfLines={1}
                        >{kw}</Text>
                      ))}
                    </View>
                  </View>
                )}

                {/* Fashion Forward — white, score + verdict */}
                {trendAlignment.fashion_forward_score != null && (
                  <View style={[styles.editorialCard, { borderWidth: 1, borderColor: COLORS.accent + '40' }]}>
                    <Text style={[styles.editorialLabel, { color: COLORS.accent }]}>{t('analysis.detailed.fashionForward').toUpperCase()}</Text>
                    <View style={styles.editorialScoreRow}>
                      <Text style={[styles.editorialScore, { color: COLORS.accent }]}>{Number(trendAlignment.fashion_forward_score).toFixed(1)}</Text>
                      <Text style={styles.editorialDenom}>/10</Text>
                    </View>
                    <ScoreProgressBar score={trendAlignment.fashion_forward_score} color={COLORS.accent} animated showValue={false} />
                    <Text style={[styles.editorialVerdict, { color: COLORS.accent }]}>
                      {trendAlignment.fashion_forward_score >= 8 ? 'AHEAD OF CURVE' : trendAlignment.fashion_forward_score >= 6 ? 'ON TREND' : 'CLASSIC CHOICE'}
                    </Text>
                  </View>
                )}

                {/* Timelessness — white, score + verdict */}
                {trendAlignment.longevity_score != null && (
                  <View style={[styles.editorialCard, { borderWidth: 1, borderColor: COLORS.primary + '40' }]}>
                    <Text style={[styles.editorialLabel, { color: COLORS.primary }]}>{t('analysis.detailed.timelessness').toUpperCase()}</Text>
                    <View style={styles.editorialScoreRow}>
                      <Text style={[styles.editorialScore, { color: COLORS.primary }]}>{Number(trendAlignment.longevity_score).toFixed(1)}</Text>
                      <Text style={styles.editorialDenom}>/10</Text>
                    </View>
                    <ScoreProgressBar score={trendAlignment.longevity_score} color={COLORS.primary} animated showValue={false} />
                    <Text style={[styles.editorialVerdict, { color: COLORS.primary }]}>
                      {trendAlignment.longevity_score >= 8 ? 'ENDURING STYLE' : trendAlignment.longevity_score >= 6 ? 'VERSATILE' : 'OF THE MOMENT'}
                    </Text>
                  </View>
                )}

              </View>

            </View>
          )}

          {/* ── 5. COLOR PALETTE ── */}
          {(palette.colors?.length > 0 || colorAnalysis.colors?.length > 0) && (
            <ColorPaletteDisplay
              colors={palette.colors || colorAnalysis.colors || []}
              scheme={colorTheory.scheme}
              explanation={colorTheory.explanation}
              psychology={psychology}
            />
          )}

          {/* ── 7. FIT & PROPORTION — bento grid ── */}
          {fitProportion.silhouette && (
            <View style={styles.fitBentoOuter}>

              {/* Section header */}
              <View style={styles.cardHeader}>
                <MaterialCommunityIcons name="human" size={13} color={COLORS.primary} />
                <Text style={styles.cardTitle}>{t('analysis.detailed.fitProportion')}</Text>
              </View>

              {/* Row 1: Silhouette+Balance hero | Volume Distribution */}
              <View style={styles.bentoRow}>

                {/* Left: hero — silhouette + balance stacked */}
                <View style={styles.bentoHero}>
                  <Text style={[styles.bentoCellMeta, { color: 'rgba(255,255,255,0.5)' }]}>SILHOUETTE</Text>
                  <Text style={styles.bentoHeroTitle}>{fitProportion.silhouette}</Text>
                  {fitBalance && (
                    <>
                      <Text style={[styles.bentoCellMeta, { color: 'rgba(255,255,255,0.4)', marginTop: 12 }]}>BALANCE</Text>
                      <Text style={styles.bentoHeroBalance}>{fitBalance.replace(/-/g, ' ')}</Text>
                    </>
                  )}
                </View>

                {/* Right: volume rings */}
                {(fitTop || fitBottom) && (
                  <View style={styles.bentoVolCell}>
                    <Text style={styles.bentoCellMeta}>VOLUME</Text>
                    <View style={styles.bentoRingRow}>
                      {fitTop && fitTopVol !== null && (
                        <View style={styles.bentoRingItem}>
                          <VolumeRing value={fitTopVol} color={COLORS.primary} label="TOP" />
                          <Text style={styles.volDesc} numberOfLines={2}>{fitTop}</Text>
                        </View>
                      )}
                      {fitBottom && fitBottomVol !== null && (
                        <View style={styles.bentoRingItem}>
                          <VolumeRing value={fitBottomVol} color={COLORS.accent} label="BTM" />
                          <Text style={[styles.volDesc, { color: COLORS.accent }]} numberOfLines={2}>{fitBottom}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                )}

              </View>

              {/* Row 3: Highlights */}
              {fitHighlights.length > 0 && (
                <View style={styles.bentoHighlightsCell}>
                  {fitHighlights.map((h, i) => (
                    <View key={i} style={styles.fitHighlightRow}>
                      <MaterialCommunityIcons name="check-circle-outline" size={14} color={COLORS.primary} />
                      <Text style={styles.fitHighlightText}>{h}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Watch note */}
              {fitWatch && (
                <View style={styles.bentoWatchCell}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={15} color={COLORS.gold} />
                  <Text style={styles.fitWatchText}>{fitWatch}</Text>
                </View>
              )}

              {/* Length notes */}
              {fitLengthNotes && (
                <View style={styles.fitNoteRow}>
                  <MaterialCommunityIcons name="ruler" size={12} color={COLORS.muted} />
                  <Text style={styles.fitNoteText}>{fitLengthNotes}</Text>
                </View>
              )}

              {/* Analysis */}
              {fitProportion.analysis && (
                <View style={styles.bentoAnalysisCell}>
                  <Text style={styles.fitAnalysisText}>{fitProportion.analysis}</Text>
                </View>
              )}

            </View>
          )}

          {/* ── 8. OCCASIONS ── */}
          {occasions.length > 0 && (
            <OccasionScoreList occasions={occasions} />
          )}

          {/* ── 9. SUGGESTIONS ── */}
          {suggestions.length > 0 && (
            <SuggestionsSection suggestions={suggestions} />
          )}

          {/* ── 10. ASK THE MIRROR — bottom CTA ── */}
          <TouchableOpacity style={styles.askMirrorFeatured} onPress={() => setShowChat(true)} activeOpacity={0.85}>
            <View style={styles.askMirrorIconWrap}>
              <MaterialCommunityIcons name="mirror" size={28} color={COLORS.gold} />
            </View>
            <View style={styles.askMirrorBody}>
              <Text style={styles.askMirrorHeadline}>Ask the Mirror</Text>
              <Text style={styles.askMirrorSub}>
                {(overallImpression.vibe_score || 0) < 7
                  ? 'Not happy with your score? Get personal styling advice'
                  : 'Want deeper style insights? Chat with your AI stylist'}
              </Text>
            </View>
            <View style={styles.askMirrorArrow}>
              <MaterialCommunityIcons name="arrow-right" size={18} color={COLORS.gold} />
            </View>
          </TouchableOpacity>

          <View style={styles.bottomSpacer} />

        </ScrollView>

        {/* Off-screen capture cards */}
        <View style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}>
          {imageUri && <ShareCard ref={shareCardRef} outfit={outfitForShare} />}
          <ShareableScoreCard
            ref={scoreCardRef}
            analysisResults={{
              overall_score: overallImpression.vibe_score,
              colors: { harmony_rating: colorAnalysis?.palette?.harmony_score },
              style: { category: styleBreakdown.primary_category },
              tone: overallImpression.tone || [],
              keywords: styleBreakdown.aesthetic_keywords || [],
              occasion: typeof occasions[0] === 'string' ? occasions[0] : occasions[0]?.name || null,
            }}
          />
        </View>

        <AIChatModal
          visible={showChat}
          onClose={() => setShowChat(false)}
          outfitData={{
            overall_score: overallImpression.vibe_score,
            style: styleBreakdown,
            colors: colorAnalysis,
          }}
        />

      </SafeAreaView>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: COLORS.background || '#FAF7F3' },
  centered:   { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  content:    { paddingBottom: 32 },
  bottomSpacer: { height: 32 },

  // ── Hero ────────────────────────────────────────────────────────────────────
  heroWrap:         { position: 'relative', marginBottom: 12 },
  heroImage:        { width: '100%', height: 380, resizeMode: 'cover' },
  // Gradient scrim at bottom so score pill always pops
  heroScrim:        { position: 'absolute', bottom: 0, left: 0, right: 0, height: 140, backgroundColor: 'transparent',
                      background: 'linear-gradient(transparent, rgba(28,20,40,0.72))' },
  heroActions:      { position: 'absolute', top: 14, right: 14, flexDirection: 'row', gap: 8 },
  heroIconBtn:      { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(28,20,40,0.58)',
                      alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  heroIconBtnDisabled: { opacity: 0.5 },

  // Score — inside quote card (flow layout)
  heroScorePill:    { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  heroScoreNum:     { fontSize: 64, fontWeight: '900', color: '#FFFFFF', lineHeight: 68, letterSpacing: -2 },
  heroScoreSub:     { flexDirection: 'column', gap: 4, marginBottom: 8 },
  heroScoreDenom:   { fontSize: 16, color: 'rgba(255,255,255,0.45)', fontWeight: '600' },
  heroLevelBadge:   { paddingHorizontal: 6, paddingVertical: 3, },
  heroLevelText:    { fontSize: 10, color: COLORS.gold, fontWeight: '700', letterSpacing: 0.5 },

  // Share score — inline in quoteScoreRight
  heroShareScoreBtn: { flexDirection: 'row', alignItems: 'center', gap: 5,
                       backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: COLORS.gold + '60',
                       borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6 },
  heroShareScoreText: { fontSize: 14, color: COLORS.gold, fontWeight: '600' },

  // Model pill — inline in quoteScoreRight
  modelPill:        { flexDirection: 'row', alignItems: 'center', gap: 4,
                       paddingHorizontal: 8, paddingVertical: 5 },
  modelPillText:    { fontSize: 10, color: 'rgba(250,247,243,0.65)', fontWeight: '600', letterSpacing: 0.2 },

  // ── Quote Card ──────────────────────────────────────────────────────────────
  quoteCard:        { backgroundColor: COLORS.accent, marginHorizontal: 16, marginBottom: 12, borderRadius: 16,
                      padding: 20, shadowColor: COLORS.accent, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  quoteScoreRow:    { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 16 },
  quoteScoreLeft:   { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  quoteScoreRight:  { flexDirection: 'column', alignItems: 'flex-end', gap: 8, paddingBottom: 4 },
  quoteDivider:     { height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginBottom: 14 },
  quoteText:        { fontSize: 16, color: 'rgba(250,247,243,0.90)', fontStyle: 'italic', lineHeight: 22,
                      marginBottom: 14, letterSpacing: 0.1 },
  toneRow:          { flexDirection: 'row', gap: 7, flexWrap: 'wrap' },
  toneChip:         { backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5,
                      borderWidth: 1, borderColor: 'rgba(255,255,255,0.20)' },
  toneChipText:     { fontSize: 14, color: COLORS.gold, fontWeight: '600', textTransform: 'capitalize' },

  // ── Ask the Mirror — featured ────────────────────────────────────────────────
  askMirrorFeatured: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 12,
                       backgroundColor: COLORS.deep || '#1C1428', borderRadius: 16, padding: 18,
                       borderWidth: 1, borderColor: COLORS.gold + '30',
                       shadowColor: COLORS.deep, shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  askMirrorIconWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.gold + '18',
                       alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.gold + '40', marginRight: 14 },
  askMirrorBody:    { flex: 1 },
  askMirrorHeadline: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', marginBottom: 3 },
  askMirrorSub:     { fontSize: 12, color: 'rgba(255,255,255,0.55)', lineHeight: 17 },
  askMirrorArrow:   { width: 32, height: 32, borderRadius: 16, backgroundColor: COLORS.gold + '18',
                      alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.gold + '40' },

  // ── Style + Trend combined row ───────────────────────────────────────────────
  styleRow:              { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, gap: 10 },
  styleDetailCard:       { flex: 3, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14,
                           shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  styleCardHeader:       { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 },
  styleCardLabel:        { fontSize: 9, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.9 },
  styleCardCategory:     { fontSize: 18, fontWeight: '800', color: COLORS.text?.primary || '#1C1428',
                           letterSpacing: -0.4, lineHeight: 22, marginBottom: 10 },
  styleCardChipRow:      { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  styleCardChip:         { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 14,
                           paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderColor: COLORS.primary + '22' },
  styleCardChipText:     { fontSize: 14, color: COLORS.text?.secondary || '#6B5B7B', fontWeight: '500' },
  aestheticLabel:        { fontSize: 9, fontWeight: '800', color: COLORS.gold + 'BB', letterSpacing: 0.9 },
  aestheticKeyword:      { fontSize: 13, fontWeight: '700', color: '#FFFFFF', letterSpacing: -0.2,
                           textTransform: 'capitalize', marginBottom: 4, lineHeight: 18 },
  trendCol:          { flex: 2, gap: 10, padding: 4, margin: -4 },
  editorialCard:     { flex: 3, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14},
  editorialLabel:    { fontSize: 8, fontWeight: '800', letterSpacing: 1, marginBottom: 9, color: COLORS.muted },
  editorialKwStack:  { gap: 5 },
  editorialKw:       { fontWeight: '700', color: '#FFFFFF', textTransform: 'capitalize', letterSpacing: -0.2, lineHeight: 18 },
  editorialKwLight:  { fontWeight: '700', color: COLORS.text?.primary || '#1C1428', textTransform: 'capitalize', letterSpacing: -0.2, lineHeight: 18 },
  editorialScoreRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, marginBottom: 7 },
  editorialScore:    { fontSize: 28, fontWeight: '900', lineHeight: 32, letterSpacing: -1.5 },
  editorialDenom:    { fontSize: 9, color: COLORS.muted, fontWeight: '600', paddingBottom: 4 },
  editorialVerdict:  { fontSize: 8, fontWeight: '800', letterSpacing: 0.8, marginTop: 6 },

  // ── Bento Grid ──────────────────────────────────────────────────────────────
  bentoRow:         { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, gap: 10 },
  bentoTile:        { flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14,
                      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  bentoTileLeft:    {},
  bentoTileRight:   {},
  bentoHeader:      { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 },
  bentoLabel:       { fontSize: 9, fontWeight: '800', color: COLORS.muted || '#9A8AA8', letterSpacing: 0.9 },
  bentoPrimaryVal:  { fontSize: 16, fontWeight: '800', color: COLORS.text?.primary || '#1C1428', marginBottom: 10, lineHeight: 21, letterSpacing: -0.2 },
  bentoChipRow:     { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  bentoChip:        { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: COLORS.primary + '22' },
  bentoChipText:    { fontSize: 10, color: COLORS.text?.secondary || '#6B5B7B', fontWeight: '500' },
  bentoKeyword:     { fontSize: 14, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', marginBottom: 4, textTransform: 'capitalize', letterSpacing: -0.2 },
  bentoScoreVal:    { fontSize: 32, fontWeight: '900', color: COLORS.text?.primary || '#1C1428', lineHeight: 36, letterSpacing: -1 },
  bentoScoreDenom:  { fontSize: 11, color: COLORS.muted, fontWeight: '600', marginBottom: 8, marginTop: -2 },

  // ── Generic card ────────────────────────────────────────────────────────────
  card:             { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12,
                      marginHorizontal: 16, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  cardHeader:       { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardTitle:        { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', flex: 1 },

  // ── Fit & Proportion ────────────────────────────────────────────────────────
  fitBalanceBadge:  { backgroundColor: COLORS.primaryPale || '#F5EDF3', borderRadius: 10, paddingHorizontal: 8,
                      paddingVertical: 3, borderWidth: 1, borderColor: COLORS.primary + '30' },
  fitBalanceText:   { fontSize: 9, color: COLORS.primary, fontWeight: '700', textTransform: 'capitalize', letterSpacing: 0.3 },
  silhouetteRow:    { marginBottom: 14 },
  silhouetteMeta:   { fontSize: 9, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.9, marginBottom: 4 },
  silhouetteText:   { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', lineHeight: 21, textTransform: 'capitalize' },
  volWrap:          { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 12, padding: 12, marginBottom: 12, gap: 10 },
  volTitle:         { fontSize: 9, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.9, marginBottom: 2 },
  volRow:           { flexDirection: 'row', alignItems: 'center', gap: 8 },
  volLabel:         { fontSize: 9, fontWeight: '800', color: COLORS.muted, letterSpacing: 0.8, width: 28 },
  volTrack:         { flex: 1, height: 8, backgroundColor: COLORS.lightGray || '#EDE8F0', borderRadius: 4, overflow: 'hidden' },
  volFill:          { height: '100%', borderRadius: 4, backgroundColor: COLORS.primary },
  volDesc:          { fontSize: 11, color: COLORS.text?.primary || '#1C1428', fontWeight: '600', textTransform: 'capitalize', marginTop: 2 },
  fitNoteRow:       { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 10 },
  fitNoteText:      { fontSize: 12, color: COLORS.muted, lineHeight: 17, flex: 1 },
  fitHighlightsWrap: { gap: 8, marginBottom: 10 },
  fitHighlightRow:  { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  fitHighlightText: { fontSize: 13, color: COLORS.text?.primary || '#1C1428', lineHeight: 19, flex: 1 },
  fitWatchRow:      { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: COLORS.gold + '12',
                      borderRadius: 10, padding: 10, marginBottom: 10 },
  fitWatchText:     { fontSize: 12, color: COLORS.text?.primary || '#1C1428', lineHeight: 18, flex: 1 },
  fitAnalysisWrap:  { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 10, padding: 12 },
  fitAnalysisText:  { fontSize: 14, color: COLORS.text?.secondary || '#9A8AA8', lineHeight: 21, fontStyle: 'italic' },

  // ── Fit & Proportion bento grid
  fitBentoOuter:        { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginHorizontal: 16, marginBottom: 12, gap: 8, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  bentoRow:             { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  bentoHero:            { flex: 3, backgroundColor: COLORS.deep, borderRadius: 12, padding: 14 },
  bentoHeroTitle:       { fontSize: 22, fontWeight: '800', color: '#FFFFFF', textTransform: 'capitalize', letterSpacing: -0.5, lineHeight: 26, marginTop: 6 },
  bentoHeroBalance:     { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.85)', textTransform: 'capitalize', marginTop: 4 },
  bentoCellMeta:        { fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: COLORS.muted },
  bentoVolCell:         { flex: 2, backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 12, padding: 12, gap: 10 },
  bentoRingRow:         { flexDirection: 'column', gap: 12 },
  bentoRingItem:        { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bentoHighlightsCell:  { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, gap: 10, borderWidth: 1, borderColor: COLORS.border || '#F0E8F0' },
  bentoWatchCell:       { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: COLORS.gold + '14', borderRadius: 12, padding: 12 },
  bentoAnalysisCell:    { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 12, padding: 14 },

  // ── Error states ────────────────────────────────────────────────────────────
  errorIcon:        { fontSize: 48, marginBottom: 16 },
  errorTitle:       { fontSize: 18, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 8 },
  errorSubtext:     { fontSize: 14, color: COLORS.text?.secondary || '#757575', textAlign: 'center', marginBottom: 24 },
  retryButton:      { backgroundColor: COLORS.primary || '#B87EA8', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 20 },
  retryButtonText:  { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});

export default DetailedAnalysisScreen;
