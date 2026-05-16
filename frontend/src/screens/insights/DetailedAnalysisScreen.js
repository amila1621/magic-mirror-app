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
import { getLevelFromScore } from '../../utils/styleLevel';



const DetailedAnalysisScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { result, imageUri, mmfashionContext, error: routeError } = route.params || {};
  const handleRetry = () => navigation.replace(SCREENS.DETAILED_ANALYSIS_LOADING, { imageUri, mmfashionContext });
  const { user } = useAuthStore();
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [showChat, setShowChat] = useState(false);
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
      const dismissed = e?.message?.toLowerCase?.().includes('dismiss') || e?.message?.toLowerCase?.().includes('did not share') || e?.error === 'User did not share';
      if (!dismissed) {
        Alert.alert('Share Failed', 'Could not share your outfit. Please try again.');
      }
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
  const level = getLevelFromScore(analysis.overall_impression?.vibe_score ?? 0);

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
    overall_score: analysis.overall_impression?.vibe_score ?? null,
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

  const colorTheory  = colorAnalysis.color_theory  || {};
  const palette      = colorAnalysis.palette        || {};
  const psychology   = colorAnalysis.psychology     || {};

  return (
    <ErrorBoundary>
      <SafeAreaView style={styles.container}>
        <AppHeader title={t('analysis.detailed.title')} onBackPress={() => navigation.goBack()} />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── Hero Zone: photo (top) + solid dark info panel (bottom) ── */}
          {imageUri && (
            <View style={styles.heroContainer}>
              {/* Photo — full bleed, no text over it */}
              <View style={styles.heroPhotoWrap}>
                <Image source={{ uri: imageUri }} style={styles.heroImage} resizeMode="cover" />
                {/* Action buttons — small dark circles, always visible */}
                <View style={styles.heroActionRow}>
                  <TouchableOpacity
                    style={[styles.heroIconBtn, (saving || sharing) && styles.heroIconBtnDisabled]}
                    onPress={handleSaveToLookbook}
                    disabled={saving || sharing}
                  >
                    <MaterialCommunityIcons
                      name={saving ? 'bookmark-check' : 'bookmark-outline'}
                      size={20}
                      color="#FFFFFF"
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.heroIconBtn, (saving || sharing) && styles.heroIconBtnDisabled]}
                    onPress={handleShare}
                    disabled={saving || sharing}
                  >
                    <MaterialCommunityIcons
                      name={sharing ? 'check' : 'share-variant-outline'}
                      size={20}
                      color="#FFFFFF"
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Info panel — solid plum, always readable */}
              <View style={styles.heroInfoPanel}>
                <View style={styles.heroScoreRow}>
                  <Text style={styles.heroScoreNumber}>
                    {overallImpression.vibe_score != null ? Number(overallImpression.vibe_score).toFixed(1) : '—'}
                  </Text>
                  <View style={styles.heroScoreRight}>
                    <Text style={styles.heroScoreDenom}>/10</Text>
                    <View style={styles.heroLevelBadge}>
                      <Text style={styles.heroLevelText}>{level.name}</Text>
                    </View>
                  </View>
                  {result?.model_used && (
                    <View style={styles.modelPill}>
                      <MaterialCommunityIcons name="brain" size={11} color={COLORS.primary} />
                      <Text style={styles.modelPillText}>{result.model_used}</Text>
                    </View>
                  )}
                </View>

                {overallImpression.text ? (
                  <Text style={styles.heroQuote}>
                    "{overallImpression.text}"
                  </Text>
                ) : null}

                {(overallImpression.tone || []).length > 0 && (
                  <View style={styles.heroToneRow}>
                    {(overallImpression.tone || []).slice(0, 3).map((tone, i) => (
                      <View key={i} style={styles.heroToneChip}>
                        <Text style={styles.heroToneChipText}>{tone}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {/* Share score button */}
                <TouchableOpacity
                  style={[styles.shareScoreBtn, sharingScore && styles.shareScoreBtnDisabled]}
                  onPress={handleShareScore}
                  disabled={sharingScore}
                >
                  <MaterialCommunityIcons name="share-variant-outline" size={15} color={COLORS.gold} />
                  <Text style={styles.shareScoreBtnText}>
                    {sharingScore ? 'Preparing…' : 'Share Score Card'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}


          {/* ── Style Breakdown ── */}
          {styleBreakdown.primary_category && (
            <View style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <MaterialCommunityIcons name="hanger" size={15} color={COLORS.primary} />
                <Text style={styles.sectionTitle}>{t('analysis.detailed.styleBreakdown')}</Text>
              </View>
              <Text style={styles.primaryCategory}>{styleBreakdown.primary_category}</Text>
              {styleBreakdown.style_elements?.length > 0 && (
                <View style={styles.elementRow}>
                  {styleBreakdown.style_elements.slice(0, 5).map((el, i) => (
                    <View key={i} style={styles.elementChip}>
                      <Text style={styles.elementChipText}>{el}</Text>
                    </View>
                  ))}
                  {styleBreakdown.style_elements.length > 5 && (
                    <View style={styles.elementChipMore}>
                      <Text style={styles.elementChipMoreText}>+{styleBreakdown.style_elements.length - 5}</Text>
                    </View>
                  )}
                </View>
              )}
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

           {/* ── Trend Alignment ── */}
          {(trendAlignment.fashion_forward_score != null || trendAlignment.longevity_score != null) && (
            <View style={styles.card}>
              <View style={styles.sectionHeaderRow}>
                <MaterialCommunityIcons name="trending-up" size={15} color={COLORS.primary} />
                <Text style={styles.sectionTitle}>{t('analysis.detailed.trendAlignment')}</Text>
              </View>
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
                  color={COLORS.deep}
                  animated
                />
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
              <View style={styles.sectionHeaderRow}>
                <MaterialCommunityIcons name="human" size={15} color={COLORS.primary} />
                <Text style={styles.sectionTitle}>{t('analysis.detailed.fitProportion')}</Text>
              </View>

              {/* Silhouette + balance badge */}
              <View style={styles.fitTopRow}>
                <View style={styles.fitSilhouetteBox}>
                  <Text style={styles.fitSilhouetteMeta}>SILHOUETTE</Text>
                  <Text style={styles.fitSilhouetteText}>{fitProportion.silhouette}</Text>
                  {fitBalance && (
                    <View style={styles.fitBalanceBadge}>
                      <Text style={styles.fitBalanceText}>{fitBalance.replace(/-/g, ' ')}</Text>
                    </View>
                  )}
                </View>
              </View>

              {/* Proportion bars */}
              {(fitTop || fitBottom) && (
                <View style={styles.fitBarsWrap}>
                  <Text style={styles.fitBarsTitle}>VOLUME DISTRIBUTION</Text>
                  {fitTop && fitTopVol !== null && (
                    <View style={styles.fitBarRow}>
                      <Text style={styles.fitBarLabel}>TOP</Text>
                      <View style={styles.fitBarTrack}>
                        <View style={[styles.fitBarFill, { width: `${Math.round(fitTopVol * 100)}%` }]} />
                      </View>
                      <Text style={styles.fitBarDesc}>{fitTop}</Text>
                    </View>
                  )}
                  {fitBottom && fitBottomVol !== null && (
                    <View style={styles.fitBarRow}>
                      <Text style={styles.fitBarLabel}>BTM</Text>
                      <View style={styles.fitBarTrack}>
                        <View style={[styles.fitBarFill, { width: `${Math.round(fitBottomVol * 100)}%` }]} />
                      </View>
                      <Text style={styles.fitBarDesc}>{fitBottom}</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Length notes */}
              {fitLengthNotes && (
                <View style={styles.fitLengthRow}>
                  <MaterialCommunityIcons name="ruler" size={13} color={COLORS.muted} />
                  <Text style={styles.fitLengthText}>{fitLengthNotes}</Text>
                </View>
              )}

              {/* What's working */}
              {fitHighlights.length > 0 && (
                <View style={styles.fitHighlightsWrap}>
                  {fitHighlights.map((h, i) => (
                    <View key={i} style={styles.fitHighlightRow}>
                      <MaterialCommunityIcons name="check-circle-outline" size={14} color={COLORS.primary} />
                      <Text style={styles.fitHighlightText}>{h}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Fit watch — issue to flag */}
              {fitWatch && (
                <View style={styles.fitWatchRow}>
                  <MaterialCommunityIcons name="alert-circle-outline" size={14} color={COLORS.gold} />
                  <Text style={styles.fitWatchText}>{fitWatch}</Text>
                </View>
              )}

              {/* Analysis quote */}
              {fitProportion.analysis && (
                <View style={styles.fitAnalysisWrap}>
                  <Text style={styles.fitAnalysisText}>{fitProportion.analysis}</Text>
                </View>
              )}
            </View>
          )}

          {/* ── Occasions ── */}
          {occasions.length > 0 && (
            <OccasionScoreList occasions={occasions} />
          )}


          {/* ── Suggestions ── */}
          {suggestions.length > 0 && (
            <SuggestionsSection suggestions={suggestions} />
          )}

          

          {/* ── Ask the Mirror ── */}
          <TouchableOpacity style={styles.askMirrorCTA} onPress={() => setShowChat(true)}>
            <View style={styles.askMirrorInner}>
              <MaterialCommunityIcons name="mirror" size={20} color={COLORS.gold} />
              <View style={styles.askMirrorTextWrap}>
                <Text style={styles.askMirrorLabel}>Ask the Mirror</Text>
                <Text style={styles.askMirrorSub}>
                  {(overallImpression.vibe_score || 0) < 7
                    ? 'Not happy with your score? Get personal tips'
                    : 'Want more style wisdom?'}
                </Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={COLORS.muted} />
            </View>
          </TouchableOpacity>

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

        {/* Ask the Mirror Chat Modal */}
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
  // ── Layout ──────────────────────────────────────────────────────────────────
  container:           { flex: 1, backgroundColor: COLORS.background || '#FAF7F3' },
  centered:            { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  content:             { paddingBottom: 48 },

  // ── Hero Zone ───────────────────────────────────────────────────────────────
  heroContainer:       { marginBottom: 16 },
  heroPhotoWrap:       { position: 'relative' },
  heroImage:           { width: '100%', height: 340, resizeMode: 'cover' },
  heroActionRow:       { position: 'absolute', top: 14, right: 14, flexDirection: 'row', gap: 8 },
  heroIconBtn:         { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(28,20,40,0.62)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  heroIconBtnDisabled: { opacity: 0.5 },
  shareScoreBtn:       { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', marginTop: 14, backgroundColor: COLORS.gold + '18', borderWidth: 1, borderColor: COLORS.gold + '50', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  shareScoreBtnText:   { fontSize: 13, color: COLORS.gold, fontWeight: '600' },
  shareScoreBtnDisabled: { opacity: 0.5 },
  heroInfoPanel:       { backgroundColor: COLORS.deep, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20 },
  heroScoreRow:        { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 12 },
  heroScoreNumber:     { fontSize: 68, fontWeight: '900', color: COLORS.gold, lineHeight: 72, letterSpacing: -2 },
  heroScoreRight:      { flexDirection: 'column', alignItems: 'flex-start', gap: 5, marginBottom: 6 },
  heroScoreDenom:      { fontSize: 17, color: 'rgba(255,255,255,0.4)', fontWeight: '600' },
  heroLevelBadge:      { backgroundColor: COLORS.gold + '22', borderWidth: 1, borderColor: COLORS.gold + '55', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  heroLevelText:       { fontSize: 11, color: COLORS.gold, fontWeight: '700' },
  modelPill:           { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5, marginBottom: 6 },
  modelPillText:       { fontSize: 11, color: COLORS.primary, fontWeight: '600', letterSpacing: 0.2 },
  heroQuote:           { fontSize: 14, color: 'rgba(250,247,243,0.80)', fontStyle: 'italic', lineHeight: 21, marginBottom: 12 },
  heroToneRow:         { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  heroToneChip:        { backgroundColor: COLORS.primary + '22', borderWidth: 1, borderColor: COLORS.primary + '55', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  heroToneChipText:    { fontSize: 12, color: COLORS.primary, fontWeight: '500', textTransform: 'capitalize' },

  // ── Cards ───────────────────────────────────────────────────────────────────
  card:                { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 18, marginBottom: 12, marginHorizontal: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },

  // ── Section headers ─────────────────────────────────────────────────────────
  sectionHeaderRow:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14},
  sectionTitle:        { fontSize: 16, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', letterSpacing: 0.1 },

  // ── Style Breakdown ─────────────────────────────────────────────────────────
  primaryCategory:     { fontSize: 19, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', letterSpacing: -0.3, marginBottom: 12 },
  elementRow:          { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  elementChip:         { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  elementChipText:     { fontSize: 13, color: COLORS.text?.secondary || '#1C1428', fontWeight: '500' },
  elementChipMore:     { backgroundColor: COLORS.lightGray, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20 },
  elementChipMoreText: { fontSize: 12, color: COLORS.muted },
  keywordRow:          { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  keywordChip:         { backgroundColor: COLORS.primaryPale, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  keywordText:         { fontSize: 12, color: COLORS.primary, fontWeight: '500', textTransform: 'capitalize' },

  // ── Fit & Proportion ────────────────────────────────────────────────────────
  fitTopRow:           { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginBottom: 16 },
  fitSilhouetteBox:    { flex: 1, gap: 6 },
  fitSilhouetteMeta:   { fontSize: 10, color: COLORS.muted, fontWeight: '700', letterSpacing: 0.8 },
  fitSilhouetteText:   { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', lineHeight: 21, textTransform: 'capitalize' },
  fitBalanceBadge:     { alignSelf: 'flex-start', backgroundColor: COLORS.primaryPale, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: COLORS.primary + '40' },
  fitBalanceText:      { fontSize: 10, color: COLORS.primary, fontWeight: '700', textTransform: 'capitalize', letterSpacing: 0.3 },
  fitBarsWrap:         { gap: 10, marginBottom: 12, backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 10, padding: 12 },
  fitBarsTitle:        { fontSize: 9, fontWeight: '700', color: COLORS.muted, letterSpacing: 0.8, marginBottom: 4 },
  fitBarRow:           { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fitBarLabel:         { fontSize: 9, fontWeight: '700', color: COLORS.muted, letterSpacing: 0.8, width: 28 },
  fitBarTrack:         { flex: 1, height: 8, backgroundColor: COLORS.lightGray || '#EDE8F0', borderRadius: 4, overflow: 'hidden' },
  fitBarFill:          { height: '100%', borderRadius: 4, backgroundColor: COLORS.primary },
  fitBarDesc:          { fontSize: 11, color: COLORS.text?.primary || '#1C1428', fontWeight: '600', textTransform: 'capitalize', width: 64 },
  fitLengthRow:        { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginBottom: 10 },
  fitLengthText:       { fontSize: 12, color: COLORS.muted, lineHeight: 17, flex: 1 },
  fitHighlightsWrap:   { gap: 7, marginBottom: 10 },
  fitHighlightRow:     { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  fitHighlightText:    { fontSize: 13, color: COLORS.text?.primary || '#1C1428', lineHeight: 19, flex: 1 },
  fitWatchRow:         { flexDirection: 'row', alignItems: 'flex-start', gap: 7, backgroundColor: COLORS.gold + '14', borderRadius: 8, padding: 10, marginBottom: 10 },
  fitWatchText:        { fontSize: 12, color: COLORS.text?.primary || '#1C1428', lineHeight: 18, flex: 1 },
  fitAnalysisWrap:     { backgroundColor: COLORS.background || '#FAF7F3', borderRadius: 10, padding: 12 },
  fitAnalysisText:     { fontSize: 13, color: COLORS.text?.secondary || '#9A8AA8', lineHeight: 20, fontStyle: 'italic' },

  // ── Ask the Mirror ──────────────────────────────────────────────────────────
  askMirrorCTA:        { backgroundColor: '#FFFFFF', borderRadius: 16, marginBottom: 12, marginHorizontal: 16, borderWidth: 1, borderColor: COLORS.border || '#F0E8F0', shadowColor: COLORS.deep, shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  askMirrorInner:      { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 },
  askMirrorTextWrap:   { flex: 1 },
  askMirrorLabel:      { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#1C1428' },
  askMirrorSub:        { fontSize: 12, color: COLORS.muted, marginTop: 2 },

  // ── Error states ────────────────────────────────────────────────────────────
  errorIcon:           { fontSize: 48, marginBottom: 16 },
  errorTitle:          { fontSize: 18, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 8 },
  errorSubtext:        { fontSize: 14, color: COLORS.text?.secondary || '#757575', textAlign: 'center', marginBottom: 24 },
  retryButton:         { backgroundColor: COLORS.primary || '#B87EA8', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 20 },
  retryButtonText:     { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});

export default DetailedAnalysisScreen;
