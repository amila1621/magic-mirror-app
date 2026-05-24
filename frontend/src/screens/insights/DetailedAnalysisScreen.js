import React, { useState, useRef, useCallback, useEffect } from 'react';
import * as FileSystem from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  SafeAreaView,
  Image,
  TouchableOpacity,
  Alert,
  Dimensions,
  Share,
  TextInput,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const SCREEN_H = Dimensions.get('window').height;
import { useTranslation } from 'react-i18next';
import { captureRef } from 'react-native-view-shot';
import RNShare from 'react-native-share';
import outfitApi from '../../api/outfitApi';
import analyzeApi from '../../api/analyzeApi';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { useAuthStore } from '../../store/zustand';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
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
      <Text style={{ fontSize: 12, fontWeight: '800', letterSpacing: 0.9, color: COLORS.muted }}>{label}</Text>
    </View>
  );
};
import { getLevelFromScore } from '../../utils/styleLevel';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PushPermissionModal from '../../components/PushPermissionModal';
import notificationService from '../../services/notificationService';
import userApi from '../../api/userApi';

const DetailedAnalysisScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const insets = useSafeAreaInsets();
  const { result, imageUri, mmfashionContext, error: routeError } = route.params || {};
  const handleRetry = () => navigation.replace(SCREENS.DETAILED_ANALYSIS_LOADING, { imageUri, mmfashionContext });
  const { user } = useAuthStore();
  const [saving, setSaving]             = useState(false);
  const [sharing, setSharing]           = useState(false);
  const [showChat, setShowChat]         = useState(false);
  const [chatImageBase64, setChatImageBase64] = useState(null);
  const [sharingScore, setSharingScore] = useState(false);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [captionText, setCaptionText]       = useState('');
  const [showCaptionCard, setShowCaptionCard] = useState(false);
  const shareCardRef = useRef();
  const scoreCardRef = useRef();

  // Show push permission prompt once after a successful analysis result
  useEffect(() => {
    if (!result) return;
    AsyncStorage.getItem('push_prompt_shown').then(shown => {
      if (!shown) setShowPushPrompt(true);
    }).catch(() => {});
  }, [result]);

  const handleEnablePush = async () => {
    setShowPushPrompt(false);
    await AsyncStorage.setItem('push_prompt_shown', 'true').catch(() => {});
    try {
      const token = await notificationService.registerForPushNotificationsAsync();
      if (token) {
        await userApi.updatePushToken(token);
        notificationService.setupNotificationListeners();
      }
    } catch (_) {}
  };

  const handleDismissPush = async () => {
    setShowPushPrompt(false);
    await AsyncStorage.setItem('push_prompt_shown', 'true').catch(() => {});
  };

  const openChat = useCallback(async () => {
    if (imageUri && !chatImageBase64) {
      try {
        const b64 = await FileSystem.readAsStringAsync(imageUri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        setChatImageBase64(b64);
      } catch (_) {
        // Non-critical — chat still works without the image via outfitData
      }
    }
    setShowChat(true);
  }, [imageUri, chatImageBase64]);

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
      const outfitId = result?.outfit_id ?? result?.data?.outfit_id ?? result?.results?.outfit_id ?? null;
      await outfitApi.saveToLookbook({
        outfit_id: outfitId,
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
        { text: t('analysis.detailed.viewLookbook'), onPress: () => navigation.navigate(SCREENS.LOOKBOOK) },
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
    if (!shareCardRef.current) {
      Alert.alert('Nothing to Share', 'No outfit image available to share.');
      return;
    }
    try {
      setSharing(true);
      await new Promise(resolve => requestAnimationFrame(resolve));
      const uri = await captureRef(shareCardRef, { format: 'png', quality: 0.9 });
      let caption;
      try {
        const captionResult = await analyzeApi.generateCaption(buildCaptionPayload(analysis));
        caption = captionResult.caption;
      } catch (captionErr) {
        console.warn('[Share] Caption API failed, using fallback:', captionErr?.message);
        caption = buildShareText(analysis);
      }
      const shareResult = await RNShare.open({ url: uri, message: caption, type: 'image/png' });
      // Only show caption card when user actually shared (v12 resolves with success:false on dismiss)
      if (shareResult?.success && !shareResult?.dismissedAction) {
        setCaptionText(caption);
        setShowCaptionCard(true);
      }
    } catch (e) {
      const dismissed =
        e?.message?.toLowerCase?.().includes('dismiss') ||
        e?.message?.toLowerCase?.().includes('did not share') ||
        e?.error === 'User did not share';
      if (dismissed) return;
      console.error('[Share] error:', e?.message, e?.error);
      Alert.alert('Share Failed', 'Could not share your outfit. Please try again.');
    } finally {
      setSharing(false);
    }
  };

  // ─── Error states ──────────────────────────────────────────────────────────
  const is429 = routeError?.status === 429;
  if (is429) {
    const detail = routeError?.data || {};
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

        

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

          {/* ── 1. HERO — full-bleed magazine cover ── */}
          <View style={styles.heroCover}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.heroCoverImage} resizeMode="cover" />
            ) : (
              <View style={[styles.heroCoverImage, { backgroundColor: COLORS.deep }]} />
            )}

            <LinearGradient
              colors={['transparent', 'rgba(28,20,40,0.55)', COLORS.deep || '#1C1428']}
              locations={[0.25, 0.62, 1]}
              style={styles.heroCoverGradient}
            />

            {/* Score + tones floating on gradient */}
            <View style={styles.heroCoverContent}>
              <View style={styles.heroCoverScoreRow}>
                <Text style={styles.heroCoverScore}>
                  {overallImpression.vibe_score != null ? Number(overallImpression.vibe_score).toFixed(1) : '—'}
                </Text>
                <View style={styles.heroCoverScoreMeta}>
                  <Text style={styles.heroCoverDenom}>/10</Text>
                  <View style={styles.heroLevelBadge}>
                    <Text style={styles.heroLevelText}>{level.name}</Text>
                  </View>
                </View>
              </View>
              {tones.length > 0 && (
                <View style={styles.heroToneRow}>
                  {tones.map((tone, i) => (
                    <View key={i} style={styles.heroToneChip}>
                      <Text style={styles.heroToneChipText}>{tone}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>

          {/* ── 2. EDITORIAL LEDE — style verdict ── */}
          <View style={styles.editorialLede}>
            <View style={styles.edLedeHeader}>
              <Text style={styles.edLedeLabel}>STYLE VERDICT</Text>
              <View style={styles.edLedeRule} />
            </View>
            {overallImpression.text ? (
              <Text style={styles.edLedeQuote}>"{overallImpression.text}"</Text>
            ) : null}
            <View style={styles.edLedeFooter}>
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



          {/* ── 3. SECTION: THE LOOK ── */}
          {styleBreakdown.primary_category && (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionHeadLabel}>THE LOOK</Text>
              <View style={styles.sectionHeadRule} />
            </View>
          )}

          {/* ── 4. THE LOOK — full-width editorial layout ── */}
          {styleBreakdown.primary_category && (
            <View style={styles.lookSection}>

              {/* Headline — category name as display type */}
              <Text style={styles.lookHeadline}>{styleBreakdown.primary_category}</Text>

              {/* Style elements as flowing prose */}
              {styleBreakdown.style_elements?.length > 0 && (
                <Text style={[E.body, { color: COLORS.text?.secondary || '#9A8AA8', marginBottom: 20, letterSpacing: 0.1 }]}>
                  {(() => {
                    const t = styleBreakdown.style_elements.slice(0, 5).map(e => e.toLowerCase()).join('  ·  ');
                    return t.charAt(0).toUpperCase() + t.slice(1);
                  })()}
                </Text>
              )}

              {/* Stat bar — Aesthetic | Fashion Forward | Timelessness */}
              {(styleBreakdown.aesthetic_keywords?.length > 0 || trendAlignment.fashion_forward_score != null || trendAlignment.longevity_score != null) && (
                <View style={styles.lookStatsBar}>

                  {styleBreakdown.aesthetic_keywords?.length > 0 && (
                    <View style={styles.lookStat}>
                      <Text style={styles.lookStatLabel}>AESTHETIC</Text>
                      {styleBreakdown.aesthetic_keywords.slice(0, 3).map((kw, i) => (
                        <Text key={i} style={[styles.lookStatKw, { opacity: 1 - i * 0.3 }]} numberOfLines={1}>{kw}</Text>
                      ))}
                    </View>
                  )}

                  {styleBreakdown.aesthetic_keywords?.length > 0 && trendAlignment.fashion_forward_score != null && (
                    <View style={styles.lookStatDivider} />
                  )}

                  {trendAlignment.fashion_forward_score != null && (
                    <View style={styles.lookStat}>
                      <Text style={styles.lookStatLabel}>FORWARD</Text>
                      <Text style={[styles.lookStatScore, { color: COLORS.accent }]}>
                        {Number(trendAlignment.fashion_forward_score).toFixed(1)}
                      </Text>
                      <Text style={[styles.lookStatVerdict, { color: COLORS.accent }]}>
                        {trendAlignment.fashion_forward_score >= 8 ? 'AHEAD OF CURVE' : trendAlignment.fashion_forward_score >= 6 ? 'ON TREND' : 'CLASSIC'}
                      </Text>
                    </View>
                  )}

                  {trendAlignment.fashion_forward_score != null && trendAlignment.longevity_score != null && (
                    <View style={styles.lookStatDivider} />
                  )}

                  {trendAlignment.longevity_score != null && (
                    <View style={styles.lookStat}>
                      <Text style={styles.lookStatLabel}>TIMELESS</Text>
                      <Text style={[styles.lookStatScore, { color: COLORS.primary }]}>
                        {Number(trendAlignment.longevity_score).toFixed(1)}
                      </Text>
                      <Text style={[styles.lookStatVerdict, { color: COLORS.primary }]}>
                        {trendAlignment.longevity_score >= 8 ? 'ENDURING' : trendAlignment.longevity_score >= 6 ? 'VERSATILE' : 'OF THE MOMENT'}
                      </Text>
                    </View>
                  )}

                </View>
              )}

            </View>
          )}

          {/* ── 5. COLOR PALETTE ── */}
          {(palette.colors?.length > 0 || colorAnalysis.colors?.length > 0) && (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionHeadLabel}>COLOR STORY</Text>
              <View style={styles.sectionHeadRule} />
            </View>
          )}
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
            <View style={styles.sectionHead}>
              <Text style={styles.sectionHeadLabel}>FIT & FORM</Text>
              <View style={styles.sectionHeadRule} />
            </View>
          )}
          {fitProportion.silhouette && (
            <View style={styles.fitSection}>

              {/* Silhouette — display headline */}
              <View style={styles.fitHeadBlock}>
                {/* <Text style={styles.fitMetaLabel}>SILHOUETTE</Text> */}
                <Text style={styles.fitSilhouetteTitle}>{fitProportion.silhouette}</Text>
               
              </View>

              {/* Volume — horizontal rings */}
              {(fitTop || fitBottom) && (
                <>
                  <View style={styles.fitDivider} />
                  <View style={styles.fitVolBlock}>
                    <Text style={styles.fitMetaLabel}>VOLUME DISTRIBUTION</Text>
                    <View style={styles.fitVolRings}>
                      {fitTop && fitTopVol !== null && (
                        <View style={styles.fitVolItem}>
                          <VolumeRing value={fitTopVol} color={COLORS.primary} label="TOP" />
                          <Text style={styles.fitVolDesc}>{fitTop}</Text>
                        </View>
                      )}
                      {fitBottom && fitBottomVol !== null && (
                        <View style={styles.fitVolItem}>
                          <VolumeRing value={fitBottomVol} color={COLORS.accent} label="BTM" />
                          <Text style={[styles.fitVolDesc, { color: COLORS.accent }]}>{fitBottom}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </>
              )}

              {/* Highlights — editorial dash list */}
              {fitHighlights.length > 0 && (
                <>
                  <View style={styles.fitDivider} />
                  <View style={styles.fitHighlightsList}>
                    {fitHighlights.map((h, i) => (
                      <View key={i} style={styles.fitHighlightLine}>
                        <Text style={styles.fitHighlightDash}>—</Text>
                        <Text style={[E.body, { flex: 1 }]}>{h}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}

              {/* Watch note — amber editor's annotation */}
              {fitWatch && (
                <View style={styles.fitWatchBlock}>
                  <Text style={styles.fitWatchLabel}>EDITOR'S NOTE</Text>
                  <Text style={E.body}>{fitWatch}</Text>
                </View>
              )}

              {/* Length — inline label */}
              {fitLengthNotes && (
               
                <View style={styles.fitWatchBlock}>
                  <Text style={styles.fitMetaLabel}>LENGTH</Text>
                   <Text style={[E.body, { flex: 1 }]}>{fitLengthNotes}</Text>
                </View>
              )}

              {/* Analysis prose */}
              {fitProportion.analysis && (
                <>
                  <View style={styles.fitDivider} />
                  <Text style={[E.body, { color: COLORS.text?.secondary || '#9A8AA8', fontStyle: 'italic' }]}>{fitProportion.analysis}</Text>
                </>
              )}

            </View>
          )}

          {/* ── 8. OCCASIONS ── */}
          {occasions.length > 0 && (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionHeadLabel}>WHERE TO WEAR</Text>
              <View style={styles.sectionHeadRule} />
            </View>
          )}
          {occasions.length > 0 && (
            <OccasionScoreList occasions={occasions} />
          )}

          {/* ── 9. SUGGESTIONS ── */}
          {suggestions.length > 0 && (
            <View style={styles.sectionHead}>
              <Text style={styles.sectionHeadLabel}>STYLE NOTES</Text>
              <View style={styles.sectionHeadRule} />
            </View>
          )}
          {suggestions.length > 0 && (
            <SuggestionsSection suggestions={suggestions} />
          )}

          {/* ── 10. ASK THE MIRROR — bottom CTA ── */}
          <TouchableOpacity style={styles.askMirrorFeatured} onPress={openChat} activeOpacity={0.85}>
            <View style={styles.askMirrorBody}>
              <Text style={[E.body, { color: '#FFFFFF', fontWeight: '700', marginBottom: 4 }]}>Ask the Mirror</Text>
              <Text style={[E.bodySmall, { color: 'rgba(255,255,255,0.55)' }]}>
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

        {/* Capture cards — positioned offscreen so invisible but fully laid out & measurable by react-native-view-shot */}
        <View style={{ position: 'absolute', top: -9999, left: -9999 }} pointerEvents="none">
          <View collapsable={false}>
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
        </View>

        <AIChatModal
          visible={showChat}
          onClose={() => setShowChat(false)}
          photoBase64={chatImageBase64}
          photoUri={imageUri}
          outfitData={{
            overall_score: overallImpression.vibe_score,
            style: styleBreakdown,
            colors: colorAnalysis,
            insights: {
              colors: Object.keys(colorAnalysis).length > 0 ? colorAnalysis : null,
              style: Object.keys(styleBreakdown).length > 0 ? styleBreakdown : null,
              fit: Object.keys(fitProportion).length > 0 ? fitProportion : null,
            },
          }}
        />

        {/* ── Hero buttons overlay — rendered last, always on top ── */}
        <View style={[styles.heroOverlay, { top: insets.top + 12 }]} pointerEvents="box-none">
          <TouchableOpacity style={styles.heroBackBtn} onPress={() => navigation.goBack()}>
            <MaterialCommunityIcons name="arrow-left" size={20} color="#FFF" />
          </TouchableOpacity>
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

        {/* Caption card — shown after sharing so user can paste into Instagram/TikTok */}
        {showCaptionCard && captionText ? (
          <View style={styles.captionCard}>
            <View style={styles.captionCardHeader}>
              <Text style={styles.captionCardTitle}>Your Caption</Text>
              <TouchableOpacity onPress={() => setShowCaptionCard(false)}>
                <MaterialCommunityIcons name="close" size={18} color={COLORS.muted} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.captionCardText}
              value={captionText}
              editable={false}
              multiline
              scrollEnabled={false}
            />
            <TouchableOpacity
              style={styles.captionCardBtn}
              onPress={() => Share.share({ message: captionText })}
            >
              <MaterialCommunityIcons name="content-copy" size={15} color={COLORS.gold} />
              <Text style={styles.captionCardBtnText}>Copy Caption</Text>
            </TouchableOpacity>
          </View>
        ) : null}

      </SafeAreaView>
      <PushPermissionModal
        visible={showPushPrompt}
        onEnable={handleEnablePush}
        onDismiss={handleDismissPush}
      />
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: COLORS.background || '#FAF7F3' },
  centered:   { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  content:    { paddingBottom: 32 },
  bottomSpacer: { height: 32 },

  // ── Hero cover — full-bleed magazine ────────────────────────────────────────
  heroCover:            { width: '100%', height: SCREEN_H * 0.62 },
  heroCoverImage:       { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  heroCoverGradient:    { position: 'absolute', bottom: 0, left: 0, right: 0, height: '72%' },
  heroCoverContent:     { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 24, paddingBottom: 30 },

  // ── Hero buttons overlay ─────────────────────────────────────────────────────
  heroOverlay:          { position: 'absolute', left: 0, right: 0, flexDirection: 'row',
                          justifyContent: 'space-between', paddingHorizontal: 16,
                          zIndex: 100, elevation: 100 },
  heroBackBtn:          { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)',
                          alignItems: 'center', justifyContent: 'center',
                          borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  heroActions:          { flexDirection: 'row', gap: 8 },
  heroIconBtn:          { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)',
                          alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  heroIconBtnDisabled:  { opacity: 0.5 },
  heroCoverScoreRow:    { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginBottom: 18 },
  heroCoverScore:       { fontSize: 80, fontWeight: '900', color: '#FFFFFF', lineHeight: 82, letterSpacing: -4 },
  heroCoverScoreMeta:   { flexDirection: 'column', gap: 6, paddingBottom: 8 },
  heroCoverDenom:       { fontSize: 18, color: 'rgba(255,255,255,0.4)', fontWeight: '600' },
  heroLevelBadge:       { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3,
                          backgroundColor: COLORS.gold + '25', borderRadius: 6, borderWidth: 1, borderColor: COLORS.gold + '50' },
  heroLevelText:        { fontSize: 10, color: COLORS.gold, fontWeight: '700', letterSpacing: 0.8 },
  heroToneRow:          { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  heroToneChip:         { backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 20, paddingHorizontal: 12,
                          paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  heroToneChipText:     { fontSize: 13, color: 'rgba(255,255,255,0.9)', fontWeight: '600', textTransform: 'capitalize' },

  // ── Editorial lede ───────────────────────────────────────────────────────────
  editorialLede:    { backgroundColor: '#FFFFFF', paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20, marginBottom: 8 },
  edLedeHeader:     { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  edLedeLabel:      { fontSize: 9, fontWeight: '800', letterSpacing: 2, color: COLORS.muted },
  edLedeRule:       { flex: 1, height: 1, backgroundColor: COLORS.border || '#F0E8F0' },
  edLedeQuote:      { fontSize: 18, color: COLORS.text?.primary || '#1C1428', fontStyle: 'italic',
                      lineHeight: 28, marginBottom: 20, letterSpacing: 0.1 },
  edLedeFooter:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  // Share score + model pill — reused in lede footer
  heroShareScoreBtn:  { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.gold + '14',
                        borderWidth: 1, borderColor: COLORS.gold + '50', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 6 },
  heroShareScoreText: { fontSize: 13, color: COLORS.gold, fontWeight: '600' },
  modelPill:          { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  modelPillText:      { fontSize: 10, color: COLORS.muted, fontWeight: '600', letterSpacing: 0.2 },

  // ── Section heads — editorial ─────────────────────────────────────────────────
  sectionHead:      { flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 16, marginTop: 8, marginBottom: 10 },
  sectionHeadLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 2, color: COLORS.muted },
  sectionHeadRule:  { flex: 1, height: 1, backgroundColor: COLORS.border || '#F0E8F0' },

  // ── THE LOOK section ────────────────────────────────────────────────────────
  lookSection:      { marginHorizontal: 16, marginBottom: 20 },
  lookHeadline:     { fontSize: 32, fontWeight: '800', color: COLORS.text?.primary || '#1C1428', letterSpacing: -1, lineHeight: 36, marginBottom: 10, textTransform: 'capitalize' },
  lookStyleDesc:    { color: COLORS.text?.secondary || '#6B5B7B', lineHeight: 24, marginBottom: 20, letterSpacing: 0.1 },
  lookStatsBar:     { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, borderTopColor: COLORS.border || '#F0E8F0', paddingTop: 16 },
  lookStat:         { flex: 1, gap: 4, paddingHorizontal: 4 },
  lookStatDivider:  { width: 1, backgroundColor: COLORS.border || '#F0E8F0', marginHorizontal: 4 },
  lookStatLabel:    { fontSize: 8, fontWeight: '800', letterSpacing: 1.2, color: COLORS.muted, marginBottom: 4 },
  lookStatKw:       { fontSize: 13, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', textTransform: 'capitalize', lineHeight: 18, letterSpacing: -0.1 },
  lookStatScore:    { fontSize: 28, fontWeight: '900', lineHeight: 32, letterSpacing: -1.5 },
  lookStatVerdict:  { fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },

  // ── Ask the Mirror — featured ────────────────────────────────────────────────
  askMirrorFeatured: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 12,
                       backgroundColor: COLORS.deep || '#1C1428', padding: 18,
                       borderWidth: 1, borderColor: COLORS.gold + '30',
                       shadowColor: COLORS.deep, shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  askMirrorIconWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.gold + '18',
                       alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.gold + '40', marginRight: 14 },
  askMirrorBody:    { flex: 1 },
  askMirrorArrow:   { width: 32, height: 32, backgroundColor: COLORS.gold + '18',
                      alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.gold + '40' },

  // ── Generic card (kept for error states only) ────────────────────────────────
  card:             { marginBottom: 12, marginHorizontal: 16 },
  cardHeader:       { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardTitle:        { fontSize: 15, fontWeight: '700', color: COLORS.text?.primary || '#1C1428', flex: 1 },

  // ── Fit & Form — open editorial anatomy ──────────────────────────────────────
  fitSection:          { marginHorizontal: 16, marginBottom: 20 },
  fitHeadBlock:        { marginBottom: 4 },
  fitMetaLabel:        { fontSize: 8, fontWeight: '800', letterSpacing: 1.5, color: COLORS.muted, marginBottom: 6 },
  fitSilhouetteTitle:  { fontSize: 36, fontWeight: '800', color: COLORS.text?.primary || '#1C1428',
                         letterSpacing: -1, lineHeight: 40, textTransform: 'capitalize', marginBottom: 12 },
  fitBalanceRow:       { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fitBalanceValue:     { fontSize: 13, fontWeight: '600', color: COLORS.text?.secondary || '#6B5B7B', textTransform: 'capitalize' },
  fitDivider:          { height: 1, backgroundColor: COLORS.border || '#F0E8F0', marginVertical: 18 },
  fitVolBlock:         { gap: 12 },
  fitVolRings:         { flexDirection: 'row', gap: 28, paddingTop: 4 },
  fitVolItem:          { alignItems: 'center', gap: 6 },
  fitVolDesc:          { fontSize: 11, fontWeight: '600', color: COLORS.text?.primary || '#1C1428',
                         textTransform: 'capitalize', textAlign: 'center' },
  fitHighlightsList:   { gap: 12 },
  fitHighlightLine:    { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  fitHighlightDash:    { fontSize: 16, color: COLORS.primary, fontWeight: '700', lineHeight: 22 },
  fitHighlightText:    { color: COLORS.text?.primary || '#1C1428', lineHeight: 22, flex: 1 },
  fitWatchBlock:       { marginTop: 16, 
                         paddingLeft: 12, paddingVertical: 2 },
  fitWatchLabel:       { fontSize: 8, fontWeight: '800', letterSpacing: 1.2, color: COLORS.gold, marginBottom: 4 },
  fitWatchText:        { color: COLORS.text?.primary || '#1C1428', lineHeight: 20 },
  fitLengthRow:        { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14 },
  fitLengthText:       { color: COLORS.text?.primary || '#1C1428', lineHeight: 18, flex: 1 },
  fitAnalysisText:     { color: COLORS.text?.secondary || '#9A8AA8', lineHeight: 22, fontStyle: 'italic' },

  // ── Error states ────────────────────────────────────────────────────────────
  errorIcon:        { fontSize: 48, marginBottom: 16 },
  errorTitle:       { fontSize: 18, fontWeight: '700', color: COLORS.text?.primary || '#333333', marginBottom: 8 },
  errorSubtext:     { fontSize: 16, color: COLORS.text?.secondary || '#757575', textAlign: 'center', marginBottom: 24 },
  retryButton:      { backgroundColor: COLORS.primary || '#B87EA8', paddingHorizontal: 28, paddingVertical: 12, borderRadius: 20 },
  retryButtonText:  { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },

  // ── Caption card (shown after sharing) ───────────────────────────────────────
  captionCard: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: COLORS.white || '#FFFFFF',
    borderTopLeftRadius: 20, borderTopRightRadius: 20,
    padding: 20, paddingBottom: 36,
    shadowColor: '#000', shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12, shadowRadius: 16, elevation: 24,
    zIndex: 200,
  },
  captionCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  captionCardTitle:  { fontSize: 13, fontWeight: '800', letterSpacing: 1, color: COLORS.muted, textTransform: 'uppercase' },
  captionCardText:   {
    fontSize: 13, color: COLORS.text?.primary || '#1C1428', lineHeight: 20,
    backgroundColor: COLORS.background || '#FAF7F3',
    borderRadius: 10, padding: 14, marginBottom: 14,
    minHeight: 80,
  },
  captionCardBtn:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
                        paddingVertical: 13, borderRadius: 14,
                        backgroundColor: COLORS.gold + '18', borderWidth: 1, borderColor: COLORS.gold + '40' },
  captionCardBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.gold },
});

export default DetailedAnalysisScreen;
