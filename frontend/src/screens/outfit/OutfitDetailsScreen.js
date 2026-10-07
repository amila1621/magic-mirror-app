import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import { BackIcon, HeartIcon, ShareIcon, TrendingUpIcon, ChatIcon, FullBodyIcon } from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';
import analyzeApi from '../../api/analyzeApi';
import { getCurrentBaseUrl } from '../../api/apiClient';
import { AppHeader } from '../../components';
import ErrorBoundary from '../../components/ErrorBoundary';
import { AIChatModal } from '../../components/chat';
import { transformOutfitData } from '../../utils/outfitDataTransformer';
import { captureRef } from 'react-native-view-shot';
import RNShare from 'react-native-share';
import ShareCard from '../../components/ShareCard';
import * as FileSystem from 'expo-file-system';

const OutfitDetailsScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

  // Extract the outfitId from navigation params - support both 'id' and 'outfitId' for compatibility
  const { outfitId, id } = route.params || {};
  const outfitIdentifier = outfitId || id;

  const [outfit, setOutfit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [showTrendsModal, setShowTrendsModal] = useState(false);
  const [showChatModal, setShowChatModal] = useState(false);
  const [sharing, setSharing]       = useState(false);
  const [photoBase64, setPhotoBase64] = useState(null);
  const shareCardRef = useRef();

  // Hairline divider color helper
  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  const cardBorderColor = isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';

  const buildShareText = (o) => {
    const score =
      o?.overall_score != null ? Math.round(o.overall_score) :
      o?.quick_score_results?.scores?.overall?.value != null ? Math.round(o.quick_score_results.scores.overall.value) :
      null;

    const quote =
      o?.overall_appeal?.flattering_assessment ||
      o?.quick_score_results?.quick_insights?.[0] ||
      o?.body_flattering?.proportions_assessment || '';

    const styleCategory = o?.style?.category;
    const occasion = o?.occasion || o?.style?.occasion;

    // Build hashtags from available data
    const hashtagSources = [
      styleCategory,
      occasion,
      ...(o?.style?.elements || []).slice(0, 2),
      ...(o?.tags || []).slice(0, 2).map(t => t?.name || t),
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

  const buildCaptionPayload = (o) => ({
    score: o?.overall_score != null
      ? Math.round(o.overall_score * 10) / 10
      : o?.quick_score_results?.scores?.overall?.value ?? null,
    style_category: o?.style?.category ?? null,
    occasion: o?.occasion ?? o?.style?.occasion ?? null,
    impression_text:
      o?.overall_appeal?.flattering_assessment ||
      o?.quick_score_results?.quick_insights?.[0] ||
      o?.body_flattering?.proportions_assessment ||
      null,
    style_elements: (o?.style?.elements || []).slice(0, 3),
    tones: [],
    aesthetic_keywords: (o?.tags || []).slice(0, 3).map(tag => tag?.name || tag).filter(Boolean),
  });

  const handleShare = async () => {
    try {
      setSharing(true);
      const uri = await captureRef(shareCardRef, { format: 'png', quality: 0.9 });
      let text;
      try {
        const result = await analyzeApi.generateCaption(buildCaptionPayload(outfit));
        text = result.caption;
      } catch {
        text = buildShareText(outfit);
      }
      await RNShare.open({ url: uri, message: text, type: 'image/png' });
    } catch (e) {
      // user dismissed or captureRef failed — non-critical
    } finally {
      setSharing(false);
    }
  };


  useEffect(() => {
    fetchOutfitDetails();
  }, [outfitIdentifier]);

  useEffect(() => {
    if (!outfit) return;
    const raw = outfit.thumbnail_url || outfit.local_photo_reference || outfit.image_url || outfit.image_path || outfit.image || outfit.imageUrl;
    if (!raw || !raw.startsWith('file://')) return;
    FileSystem.readAsStringAsync(raw, { encoding: FileSystem.EncodingType.Base64 })
      .then(b64 => setPhotoBase64(b64))
      .catch(() => {});
  }, [outfit]);

  const fetchOutfitDetails = async () => {
    if (!outfitIdentifier) {
      setError('No outfit ID provided');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Get outfit passed from navigation params first if available
      const outfitParam = route.params?.outfit;
      if (outfitParam) {
        const transformedOutfit = transformOutfitData(outfitParam, { source: 'details' });
        setOutfit(transformedOutfit);
        setIsFavorite(transformedOutfit.is_favorite);
        setLoading(false);
        return;
      }

      const response = await outfitApi.getOutfit(outfitIdentifier);

      if (response && (response.data || response)) {
        // Handle different API response formats
        let outfitData;
        if (response.data && response.data.data) {
          outfitData = response.data.data;
        } else if (response.data) {
          outfitData = response.data;
        } else {
          outfitData = response;
        }

        const transformedOutfit = transformOutfitData(outfitData, { source: 'details' });
        setOutfit(transformedOutfit);
        setIsFavorite(transformedOutfit.is_favorite);
      } else {
        setError('Failed to load outfit details - invalid data format');
      }
    } catch (err) {
      setError('Failed to load outfit details. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleFavorite = async () => {
    try {
      const updatedValue = !isFavorite;
      setIsFavorite(updatedValue); // Optimistic update

      await outfitApi.updateOutfit(outfitIdentifier, {
        is_favorite: updatedValue
      });
    } catch {
      setIsFavorite(isFavorite);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={E.container}>
        <AppHeader
          title={t('outfit.details.title')}
          onBackPress={() => navigation.goBack()}
        />

        <View style={E.center}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[E.bodySmall, { marginTop: 12 }]}>{t('common.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !outfit) {
    return (
      <SafeAreaView style={E.container}>
       <AppHeader
          title={t('outfit.details.title')}
          onBackPress={() => navigation.goBack()}
        />

        <View style={E.center}>
          <Text style={[E.emptyTitle, { color: theme.error }]}>OOPS</Text>
          <Text style={[E.emptySub, { marginBottom: 24 }]}>{error || 'Could not load outfit details'}</Text>
          <TouchableOpacity
            style={[E.btnFilled, { paddingHorizontal: 28 }]}
            onPress={fetchOutfitDetails}
          >
            <Text style={E.btnText}>{t('common.retry').toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ErrorBoundary>
    <SafeAreaView style={E.container}>
     <AppHeader
       title={t('outfit.details.title')}
       onBackPress={() => navigation.goBack()}
     />

      <ScrollView contentContainerStyle={S.scrollContent}>
        {/* Outfit Image */}
        <View style={S.imageContainer}>
          <Image
            source={{ uri: (() => {
              const raw = outfit.thumbnail_url || outfit.local_photo_reference || outfit.image_url || outfit.image_path || outfit.image || outfit.imageUrl;
              if (!raw) return undefined;
              if (raw.startsWith('http') || raw.startsWith('file://') || raw.startsWith('data:')) return raw;
              return `${getCurrentBaseUrl().replace('/api/v1', '')}${raw}`;
            })() }}
            style={S.outfitImage}
            defaultSource={require('../../../assets/images/placeholder-outfit.png')}
          />

          {/* Action buttons overlay */}
          <View style={S.actionButtons}>
            <TouchableOpacity
              style={S.actionButton}
              onPress={toggleFavorite}
            >
              <HeartIcon
                size={24}
                color={isFavorite ? theme.error : theme.white}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={S.actionButton}
              onPress={() => setShowChatModal(true)}
            >
              <ChatIcon size={24} color={theme.white} />
            </TouchableOpacity>

            <TouchableOpacity style={S.actionButton} onPress={handleShare} disabled={sharing}>
              <ShareIcon size={24} color={theme.white} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Analysis Info */}
        <View style={[S.analysisContainer, { backgroundColor: theme.surface }]}>
          <Text style={[E.heading, { fontSize: 18, marginBottom: 6 }]}>
            {outfit.title || 'Outfit Analysis'}
          </Text>

          <View style={{ marginBottom: 16 }}>
            <Text style={E.label}>
              ANALYZED {new Date(outfit.created_at).toLocaleDateString().toUpperCase()}
            </Text>
          </View>

          {/* Style Insights */}
          {(outfit.insights || outfit.overall_appeal || outfit.style || outfit.overall_score != null) && (
            <View style={S.section}>
              {/* Parse insights data - handle both string and object formats */}
              {(() => {
                let insightsData = outfit.insights;

                // Parse if it's a string (JSON)
                if (typeof insightsData === 'string') {
                  try {
                    insightsData = JSON.parse(insightsData);
                  } catch {
                    insightsData = null;
                  }
                }

                // If no raw insights blob, build synthetic from top-level transformed fields
                if (!insightsData || typeof insightsData !== 'object') {
                  insightsData = {
                    style: outfit.style,
                    fit: outfit.fit,
                    overall_score: outfit.overall_score,
                    colors: { secondary: outfit.colors?.secondaryHex || [] },
                    overall_appeal: outfit.overall_appeal,
                    trends: outfit.trends,
                  };
                } else {
                  // Normalize: style saved as plain string (e.g. from saveToLookbook)
                  if (typeof insightsData.style === 'string') {
                    insightsData = {
                      ...insightsData,
                      style: { category: insightsData.style, elements: [] },
                    };
                  }
                  // Merge in top-level fields that might be missing from raw insights
                  if (!insightsData.overall_appeal && outfit.overall_appeal) {
                    insightsData = { ...insightsData, overall_appeal: outfit.overall_appeal };
                  }
                  if (!insightsData.fit && outfit.fit) {
                    insightsData = { ...insightsData, fit: outfit.fit };
                  }
                  if (!insightsData.trends && outfit.trends) {
                    insightsData = { ...insightsData, trends: outfit.trends };
                  }
                }

                // Secondary colors: normalize each entry — may be a string (plain name),
                // a JSON-encoded string ('{"name":"...","hex":"#..."}'), or an object.
                const parseColor = (c) => {
                  if (typeof c === 'object' && c !== null) return c;
                  if (typeof c === 'string') {
                    if (c.startsWith('{')) {
                      try { return JSON.parse(c); } catch (_) {}
                    }
                    return { name: c };
                  }
                  return { name: String(c) };
                };
                const insightColors = Array.isArray(insightsData.colors?.secondary)
                  ? insightsData.colors.secondary.map(parseColor)
                  : [];

                // Also check top-level overall_score (from transformOutfitData)
                const overallScore = insightsData.overall_score != null
                  ? insightsData.overall_score
                  : outfit.overall_score;

                return (
                  <>
                    {/* Vibe + Color swatches — single row */}
                    {(overallScore != null || insightColors.length > 0) && (
                      <View style={S.scoreColorRow}>
                        {/* Vibe */}
                        {overallScore != null && (
                          <View style={[S.scoreCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }, insightColors.length === 0 && { flex: 1 }]}>
                            <Text style={E.label}>VIBE</Text>
                            <View style={S.scoreValueContainer}>
                              <Text style={[E.displayNum, { fontSize: 36, color: theme.primary, lineHeight: 40 }]}>
                                {typeof overallScore === 'number'
                                  ? (overallScore <= 1.0 ? (overallScore * 10).toFixed(1) : overallScore.toFixed(1))
                                  : overallScore}
                              </Text>
                              <Text style={[E.bodySmall, { color: theme.primary, marginBottom: 4, marginLeft: 2 }]}>/10</Text>
                            </View>
                          </View>
                        )}

                        {/* Color swatches */}
                        {insightColors.length > 0 && (
                          <View style={[S.colorsCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }, overallScore == null && { flex: 1 }]}>
                            <Text style={E.label}>COLORS</Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
                              {insightColors.map((color, idx) => (
                                <View key={idx} style={S.colorSwatchRow}>
                                  {/^#[0-9A-Fa-f]{6}$/.test(color?.hex || '') && (
                                    <View style={[S.colorDot, { backgroundColor: color.hex }]} />
                                  )}
                                  <Text style={E.bodySmall}>{color?.name || color}</Text>
                                </View>
                              ))}
                            </View>
                          </View>
                        )}
                      </View>
                    )}

                    {/* Style Elements + Perfect For */}
                    {(insightsData.style?.elements?.length > 0 || insightsData.occasion_analysis?.suitable_occasions?.length > 0) && (
                      <View style={[S.elementsCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                        {insightsData.style?.elements?.length > 0 && (
                          <>
                            <Text style={[E.label, { marginBottom: 8 }]}>ELEMENTS</Text>
                            <View style={{ marginTop: 4 }}>
                              {insightsData.style.elements.map((element, idx) => (
                                <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                                  <Text style={[E.bodySmall, { color: theme.primary, marginRight: 6 }]}>•</Text>
                                  <Text style={E.bodySmall}>{element.replace(/_/g, ' ')}</Text>
                                </View>
                              ))}
                            </View>
                          </>
                        )}
                        {insightsData.occasion_analysis?.suitable_occasions?.length > 0 && (
                          <>
                            <Text style={[E.label, { marginTop: insightsData.style?.elements?.length > 0 ? 12 : 0, marginBottom: 8 }]}>PERFECT FOR</Text>
                            <View style={[E.chipWrap, { marginTop: 4 }]}>
                              {insightsData.occasion_analysis.suitable_occasions.map((occ, i) => (
                                <View key={i} style={[E.chip, E.chipOn]}>
                                  <Text style={[E.chipTxt, E.chipTxtOn]}>{occ.toUpperCase()}</Text>
                                </View>
                              ))}
                            </View>
                          </>
                        )}
                      </View>
                    )}



                    {/* Overall Impression (from Detailed Analysis / Claude) */}
                    {insightsData.overall_impression && (
                      <View style={[S.impressionCard, { borderWidth: 1, borderColor: theme.primary + '40', backgroundColor: theme.primary + '08' }]}>
                        <Text style={[E.label, { color: theme.primary, marginBottom: 8 }]}>OVERALL IMPRESSION</Text>
                        <Text style={[E.body, { color: theme.primary, fontStyle: 'italic' }]}>
                          "{insightsData.overall_impression}"
                        </Text>
                        {insightsData.overall_tone && insightsData.overall_tone.length > 0 && (
                          <View style={[E.chipWrap, { marginTop: 8 }]}>
                            {insightsData.overall_tone.map((tone, i) => (
                              <View key={i} style={E.chip}>
                                <Text style={E.chipTxt}>{tone.toUpperCase()}</Text>
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {/* First Impression (from quick score / overall_appeal) */}
                    {insightsData.overall_appeal && insightsData.overall_appeal.first_impression && (
                      <View style={[S.impressionCard, { borderWidth: 1, borderColor: theme.primary + '40', backgroundColor: theme.primary + '08' }]}>
                        <Text style={[E.label, { color: theme.primary, marginBottom: 8 }]}>FIRST IMPRESSION</Text>
                        <Text style={[E.body, { color: theme.primary, fontStyle: 'italic' }]}>
                          "{insightsData.overall_appeal.first_impression}"
                        </Text>
                      </View>
                    )}


                    {/* Style Assessment (from _build_outfit_insights backend format) */}
                    {insightsData.style_assessment && (
                      <View style={[S.elementsCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                        <Text style={[E.label, { marginBottom: 8 }]}>STYLE ASSESSMENT</Text>
                        <View style={{ marginTop: 4 }}>
                          {insightsData.style_assessment.primary_style && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                              <Text style={[E.bodySmall, { color: theme.primary, marginRight: 6 }]}>•</Text>
                              <Text style={E.bodySmall}>
                                <Text style={{ fontWeight: '700' }}>Style: </Text>
                                {insightsData.style_assessment.primary_style.replace(/_/g, ' ')}
                              </Text>
                            </View>
                          )}
                          {insightsData.style_assessment.style_notes && (
                            <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 }}>
                              <Text style={[E.bodySmall, { color: theme.primary, marginRight: 6 }]}>•</Text>
                              <Text style={[E.bodySmall, { flex: 1 }]}>
                                <Text style={{ fontWeight: '700' }}>Notes: </Text>
                                {insightsData.style_assessment.style_notes}
                              </Text>
                            </View>
                          )}
                          {insightsData.style_assessment.style_confidence != null && (
                            <View style={S.harmonyContainer}>
                              <Text style={[E.label, { width: 80 }]}>CONFIDENCE</Text>
                              <View style={[S.harmonyBarContainer, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                                <View style={[S.harmonyBar, { width: `${insightsData.style_assessment.style_confidence * 100}%`, backgroundColor: theme.primary }]} />
                              </View>
                              <Text style={E.caption}>{Math.round(insightsData.style_assessment.style_confidence * 100)}%</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    )}

                    {/* Color Analysis (from _build_outfit_insights backend format) */}
                    {insightsData.color_analysis && (
                      <View style={[S.insightItem, { borderBottomWidth: 1, borderBottomColor: hairlineColor }]}>
                        <Text style={[E.label, { marginBottom: 8 }]}>COLOR ANALYSIS</Text>
                        <View style={S.insightContent}>
                          {insightsData.color_analysis.primary_color && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
                              {/^#[0-9A-Fa-f]{6}$/.test(insightsData.color_analysis.primary_color.hex || '') && (
                                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: insightsData.color_analysis.primary_color.hex, marginRight: 6, borderWidth: 1, borderColor: hairlineColor }} />
                              )}
                              <Text style={E.bodySmall}>
                                <Text style={{ fontWeight: '700' }}>Primary: </Text>
                                {insightsData.color_analysis.primary_color.name}
                              </Text>
                            </View>
                          )}
                          {insightsData.color_analysis.accent_colors && insightsData.color_analysis.accent_colors.length > 0 && (
                            <View style={{ marginBottom: 6 }}>
                              <Text style={[E.label, { marginBottom: 4 }]}>ACCENT COLORS</Text>
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                                {insightsData.color_analysis.accent_colors.map((c, i) => (
                                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 10, marginBottom: 4 }}>
                                    {/^#[0-9A-Fa-f]{6}$/.test(c.hex || '') && (
                                      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c.hex, marginRight: 4, borderWidth: 1, borderColor: hairlineColor }} />
                                    )}
                                    <Text style={E.bodySmall}>{c.name}</Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}
                          {insightsData.color_analysis.color_harmony != null && (
                            <View style={S.harmonyContainer}>
                              <Text style={[E.label, { width: 80 }]}>HARMONY</Text>
                              <View style={[S.harmonyBarContainer, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                                <View style={[S.harmonyBar, { width: `${insightsData.color_analysis.color_harmony * 100}%`, backgroundColor: theme.primary }]} />
                              </View>
                              <Text style={E.caption}>{Math.round(insightsData.color_analysis.color_harmony * 100)}%</Text>
                            </View>
                          )}
                          {insightsData.color_analysis.color_notes && (
                            <Text style={[E.bodySmall, { marginTop: 4 }]}>{insightsData.color_analysis.color_notes}</Text>
                          )}
                        </View>
                      </View>
                    )}

                    {/* Fit Analysis (from _build_outfit_insights backend format) */}
                    {insightsData.fit_analysis && (
                      <View style={[S.insightItem, { borderBottomWidth: 1, borderBottomColor: hairlineColor }]}>
                        <Text style={[E.label, { marginBottom: 8 }]}>FIT ANALYSIS</Text>
                        <View style={S.insightContent}>
                          {insightsData.fit_analysis.silhouette && (
                            <Text style={E.bodySmall}>
                              <Text style={{ fontWeight: '700' }}>Silhouette: </Text>
                              {insightsData.fit_analysis.silhouette}
                            </Text>
                          )}
                          {insightsData.fit_analysis.fit_rating != null && (
                            <View style={S.harmonyContainer}>
                              <Text style={[E.label, { width: 80 }]}>FIT RATING</Text>
                              <View style={[S.harmonyBarContainer, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                                <View style={[S.harmonyBar, { width: `${insightsData.fit_analysis.fit_rating * 100}%`, backgroundColor: theme.primary }]} />
                              </View>
                              <Text style={E.caption}>{Math.round(insightsData.fit_analysis.fit_rating * 100)}%</Text>
                            </View>
                          )}
                          {insightsData.fit_analysis.fit_notes && (
                            <Text style={[E.bodySmall, { marginTop: 4 }]}>{insightsData.fit_analysis.fit_notes}</Text>
                          )}
                        </View>
                      </View>
                    )}

                    {/* Occasion Analysis (from _build_outfit_insights backend format) */}
                    {insightsData.occasion_analysis && (
                      <View style={[S.insightItem, { borderBottomWidth: 1, borderBottomColor: hairlineColor }]}>
                        <Text style={[E.label, { marginBottom: 8 }]}>OCCASION ANALYSIS</Text>
                        <View style={S.insightContent}>
                          {insightsData.occasion_analysis.formality_level && (
                            <Text style={E.bodySmall}>
                              <Text style={{ fontWeight: '700' }}>Formality: </Text>
                              {insightsData.occasion_analysis.formality_level}
                            </Text>
                          )}
                          {insightsData.occasion_analysis.season && (
                            <Text style={E.bodySmall}>
                              <Text style={{ fontWeight: '700' }}>Season: </Text>
                              {insightsData.occasion_analysis.season}
                            </Text>
                          )}
                          {insightsData.occasion_analysis.suitable_occasions && insightsData.occasion_analysis.suitable_occasions.length > 0 && (
                            <View style={{ marginTop: 4 }}>
                              <Text style={[E.label, { marginBottom: 6 }]}>PERFECT FOR</Text>
                              <View style={E.chipWrap}>
                                {insightsData.occasion_analysis.suitable_occasions.map((occ, i) => (
                                  <View key={i} style={E.chip}>
                                    <Text style={E.chipTxt}>{occ.toUpperCase()}</Text>
                                  </View>
                                ))}
                              </View>
                            </View>
                          )}
                          {insightsData.occasion_analysis.appropriateness_rating != null && (
                            <View style={S.harmonyContainer}>
                              <Text style={[E.label, { width: 80 }]}>APPROP.</Text>
                              <View style={[S.harmonyBarContainer, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)' }]}>
                                <View style={[S.harmonyBar, { width: `${insightsData.occasion_analysis.appropriateness_rating * 100}%`, backgroundColor: theme.primary }]} />
                              </View>
                              <Text style={E.caption}>{Math.round(insightsData.occasion_analysis.appropriateness_rating * 100)}%</Text>
                            </View>
                          )}
                        </View>
                      </View>
                    )}

                    {/* Quick Analysis Buttons */}
                    <View style={S.quickAnalysisContainer}>
                      {/* Trends Analysis Button */}
                      {insightsData.trends && insightsData.trends.length > 0 && (
                        <TouchableOpacity
                          style={[S.analysisButton, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}
                          onPress={() => setShowTrendsModal(true)}
                        >
                          <View style={S.analysisButtonContent}>
                            <View style={S.analysisIconContainer}>
                              <View style={[S.trendIconWrapper, { backgroundColor: theme.warning }]}>
                                <TrendingUpIcon size={20} color={theme.white} />
                                <View style={[S.trendBadge, { borderWidth: 1, borderColor: theme.warning }]}>
                                  <Text style={[E.label, { color: theme.warning, letterSpacing: 0 }]}>{insightsData.trends.length}</Text>
                                </View>
                              </View>
                            </View>
                            <View style={S.analysisButtonText}>
                              <Text style={[E.labelLg, { marginBottom: 2 }]}>TREND ANALYSIS</Text>
                              <Text style={E.caption}>
                                {insightsData.trends.length} TREND{insightsData.trends.length !== 1 ? 'S' : ''} MATCHED
                              </Text>
                            </View>
                            <View style={S.analysisButtonIndicator}>
                              <Text style={[E.label, { color: theme.primary }]}>→</Text>
                            </View>
                          </View>
                        </TouchableOpacity>
                      )}
                    </View>
                  </>
                );
              })()}
            </View>
          )}

          {/* Color Palette */}
          {outfit.colors && outfit.colors.length > 0 && (
            <View style={[S.section, { borderTopWidth: 1, borderTopColor: hairlineColor, paddingTop: 16 }]}>
              <Text style={[E.label, { marginBottom: 12 }]}>COLOR PALETTE</Text>
              <View style={S.colorPalette}>
                {outfit.colors.map((color, index) => (
                  <View
                    key={index}
                    style={[S.colorSwatch, { backgroundColor: color, borderWidth: 1, borderColor: hairlineColor }]}
                  />
                ))}
              </View>
            </View>
          )}

          {/* Enhanced Insights - Overall Appeal & Confidence */}
          {outfit.overall_appeal && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={[E.labelLg]}>OVERALL APPEAL</Text>
                {outfit.overall_appeal.confidence_rating && (
                  <View style={[E.pill, E.pillPrimary]}>
                    <Text style={[E.pillTxt, E.pillPrimaryTxt]}>
                      {Math.round(outfit.overall_appeal.confidence_rating * 100)}%
                    </Text>
                  </View>
                )}
              </View>

              {/* Confidence Progress Bar */}
              {outfit.overall_appeal.confidence_rating && (
                <View style={[E.progressTrack, { marginBottom: 16 }]}>
                  <View style={[E.progressFill, { width: `${outfit.overall_appeal.confidence_rating * 100}%`, backgroundColor: theme.primary }]} />
                </View>
              )}

              {/* Assessment Content */}
              {outfit.overall_appeal.flattering_assessment && (
                <View style={{ marginBottom: 16 }}>
                  <Text style={E.body}>
                    {outfit.overall_appeal.flattering_assessment}
                  </Text>
                </View>
              )}

              {/* Standout Positives */}
              {outfit.overall_appeal.standout_positives && (
                <View style={S.cardPositives}>
                  <Text style={[E.label, { marginBottom: 8 }]}>WHAT WORKS GREAT</Text>
                  {outfit.overall_appeal.standout_positives.slice(0, 3).map((positive, index) => (
                    <View key={index} style={{ marginBottom: 6 }}>
                      <Text style={[E.bodySmall, { color: theme.primary }]}>{positive}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Human Illustration */}
              <View style={S.cardIllustration}>
                <FullBodyIcon size={28} color={theme.primary + '25'} />
              </View>
            </View>
          )}

          {/* Body Flattering Analysis */}
          {outfit.body_flattering && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={E.labelLg}>BODY FLATTERING</Text>
                {outfit.body_flattering.silhouette_rating && (
                  <View style={[E.pill, E.pillPrimary]}>
                    <Text style={[E.pillTxt, E.pillPrimaryTxt]}>
                      {Math.round(outfit.body_flattering.silhouette_rating * 100)}%
                    </Text>
                  </View>
                )}
              </View>

              {/* Silhouette Progress Bar */}
              {outfit.body_flattering.silhouette_rating && (
                <View style={[E.progressTrack, { marginBottom: 16 }]}>
                  <View style={[E.progressFill, { width: `${outfit.body_flattering.silhouette_rating * 100}%`, backgroundColor: theme.primary }]} />
                </View>
              )}

              {/* Proportions Assessment */}
              {outfit.body_flattering.proportions_assessment && (
                <View style={{ marginBottom: 16 }}>
                  <Text style={E.body}>
                    {outfit.body_flattering.proportions_assessment}
                  </Text>
                </View>
              )}

              {/* Features Enhanced */}
              {outfit.body_flattering.enhances_features && (
                <View style={S.cardPositives}>
                  <Text style={[E.label, { marginBottom: 8 }]}>ENHANCES YOUR</Text>
                  {outfit.body_flattering.enhances_features.map((feature, index) => (
                    <View key={index} style={{ marginBottom: 6 }}>
                      <Text style={[E.bodySmall, { color: theme.primary }]}>{feature}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Occasion Appropriateness */}
          {outfit.occasion_appropriateness && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={E.labelLg}>OCCASION SUITABILITY</Text>
                {outfit.occasion_appropriateness.appropriateness_rating && (
                  <View style={[E.pill, E.pillPrimary]}>
                    <Text style={[E.pillTxt, E.pillPrimaryTxt]}>
                      {Math.round(outfit.occasion_appropriateness.appropriateness_rating * 100)}%
                    </Text>
                  </View>
                )}
              </View>

              {/* Appropriateness Progress Bar */}
              {outfit.occasion_appropriateness.appropriateness_rating && (
                <View style={[E.progressTrack, { marginBottom: 16 }]}>
                  <View style={[E.progressFill, { width: `${outfit.occasion_appropriateness.appropriateness_rating * 100}%`, backgroundColor: theme.primary }]} />
                </View>
              )}

              {/* Context Notes */}
              {outfit.occasion_appropriateness.context_notes && (
                <View style={{ marginBottom: 16 }}>
                  <Text style={E.body}>
                    {outfit.occasion_appropriateness.context_notes}
                  </Text>
                </View>
              )}

              {/* Suitable Occasions */}
              {outfit.occasion_appropriateness.suitable_occasions && (
                <View style={S.cardPositives}>
                  <Text style={[E.label, { marginBottom: 8 }]}>PERFECT FOR</Text>
                  {outfit.occasion_appropriateness.suitable_occasions.map((occasion, index) => (
                    <View key={index} style={{ marginBottom: 6 }}>
                      <Text style={[E.bodySmall, { color: theme.primary }]}>{occasion}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Suggestions Section — combines outfit.suggestions + insights.suggestions */}
          {(() => {
            const extractText = (s) => {
              if (typeof s === 'string') return s;
              if (typeof s === 'object' && s !== null) {
                return s.text || s.suggestion || s.title || null;
              }
              return null;
            };

            // Normalise outfit.suggestions (handles {items:[...]}, arrays, strings)
            let fromOutfit = outfit.suggestions || [];
            if (typeof fromOutfit === 'string') { try { fromOutfit = JSON.parse(fromOutfit); } catch (_) { fromOutfit = []; } }
            if (!Array.isArray(fromOutfit) && Array.isArray(fromOutfit?.items)) fromOutfit = fromOutfit.items;
            if (!Array.isArray(fromOutfit)) fromOutfit = [];

            // Normalise insights.suggestions
            let insightsSugs = outfit.insights?.suggestions || [];
            if (typeof insightsSugs === 'string') { try { insightsSugs = JSON.parse(insightsSugs); } catch (_) { insightsSugs = []; } }
            if (!Array.isArray(insightsSugs)) insightsSugs = [];

            // Merge: outfit.suggestions first, then any extras from insights
            const outfitTexts = fromOutfit.map(extractText).filter(Boolean);
            const insightTexts = insightsSugs.map(extractText).filter(Boolean);
            const seen = new Set(outfitTexts);
            const combined = [...outfitTexts, ...insightTexts.filter(t => !seen.has(t))];

            if (combined.length === 0) return null;

            return (
              <View style={[S.elementsCard, { alignSelf: 'stretch', borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                <Text style={[E.label, { marginBottom: 8 }]}>STYLE SUGGESTIONS</Text>
                <View style={{ marginTop: 4 }}>
                  {combined.map((tip, index) => (
                    <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 }}>
                      <Text style={[E.bodySmall, { color: theme.primary, marginRight: 6 }]}>•</Text>
                      <Text style={[E.bodySmall, { flex: 1 }]}>{tip}</Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })()}

          {/* Detected Clothing Items */}
          {outfit.wardrobe_items && outfit.wardrobe_items.length > 0 && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={E.labelLg}>DETECTED ITEMS</Text>
                <View style={[E.pill, E.pillPrimary]}>
                  <Text style={[E.pillTxt, E.pillPrimaryTxt]}>{outfit.wardrobe_items.length}</Text>
                </View>
              </View>
              {outfit.wardrobe_items.map((item, index) => (
                <View key={index} style={[S.wardrobeItemRow, { borderBottomWidth: 1, borderBottomColor: hairlineColor }]}>
                  <View style={S.wardrobeItemLeft}>
                    {item.color_hex && /^#[0-9A-Fa-f]{6}$/.test(item.color_hex) && (
                      <View style={[S.wardrobeColorDot, { backgroundColor: item.color_hex }]} />
                    )}
                    <View>
                      <Text style={[E.body, { fontSize: 13, textTransform: 'capitalize' }]}>{item.type?.replace(/_/g, ' ')}</Text>
                      <Text style={[E.caption, { textTransform: 'capitalize' }]}>{item.category} · {item.color}</Text>
                    </View>
                  </View>
                  <View style={S.wardrobeItemRight}>
                    {item.pattern && item.pattern !== 'solid' && (
                      <View style={E.pill}>
                        <Text style={E.pillTxt}>{item.pattern.toUpperCase()}</Text>
                      </View>
                    )}
                    {item.formality && (
                      <View style={[E.pill, E.pillPrimary]}>
                        <Text style={[E.pillTxt, E.pillPrimaryTxt]}>{item.formality.toUpperCase()}</Text>
                      </View>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Recommendations */}
          {outfit.recommendations && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={E.labelLg}>RECOMMENDATIONS</Text>
              </View>
              <View>
                <Text style={E.body}>
                  {outfit.recommendations}
                </Text>
              </View>
            </View>
          )}

          {/* Tags */}
          {outfit.tags && outfit.tags.length > 0 && (
            <View style={[S.overallAppealCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
              <View style={S.cardHeader}>
                <Text style={E.labelLg}>TAGS</Text>
              </View>
              <View style={E.chipWrap}>
                {outfit.tags.map((tag, index) => (
                  <View key={index} style={E.chip}>
                    <Text style={E.chipTxt}>
                      {(typeof tag === 'string' ? tag : tag.name || `Tag ${index + 1}`).toUpperCase()}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Trends Analysis Modal */}
      <Modal
        visible={showTrendsModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowTrendsModal(false)}
      >
        <SafeAreaView style={[S.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[S.modalHeader, S.trendModalHeader, { backgroundColor: theme.warning }]}>
            <TouchableOpacity
              style={S.modalBackButton}
              onPress={() => setShowTrendsModal(false)}
            >
              <BackIcon size={24} color={theme.white} />
            </TouchableOpacity>

            <View style={S.modalHeaderCenter}>
              <View style={[S.modalIconContainer]}>
                <TrendingUpIcon size={24} color={theme.white} />
              </View>
              <Text style={[E.label, { color: theme.white, letterSpacing: 2.5, fontSize: 11 }]}>TREND ANALYSIS</Text>
            </View>

            <TouchableOpacity
              style={S.modalCloseButton}
              onPress={() => setShowTrendsModal(false)}
            >
              <Text style={[E.label, { color: theme.white, letterSpacing: 0, fontSize: 14 }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={S.modalContent}>
            {(() => {
              let insightsData = outfit.insights;
              if (typeof insightsData === 'string') {
                try { insightsData = JSON.parse(insightsData); } catch { insightsData = null; }
              }

              return insightsData?.trends?.length > 0 ? (
                <View style={S.enhancedModalContent}>
                  {/* Trends Overview */}
                  <View style={S.trendsOverview}>
                    <View style={[S.overviewCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                      <Text style={[E.displayNum, { color: theme.warning }]}>{insightsData.trends.length}</Text>
                      <Text style={[E.label, { marginTop: 4 }]}>TRENDS MATCHED</Text>
                    </View>
                    <View style={[S.overviewCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                      <Text style={[E.displayNum, { color: theme.warning }]}>
                        {Math.round(insightsData.trends.reduce((acc, trend) => acc + (trend.match || 0), 0) / insightsData.trends.length * 100)}%
                      </Text>
                      <Text style={[E.label, { marginTop: 4 }]}>AVG MATCH</Text>
                    </View>
                  </View>

                  {/* Trends List */}
                  <View style={S.trendsSection}>
                    <Text style={[E.sectionTitle]}>TRENDING MATCHES</Text>
                    {insightsData.trends.map((trend, index) => (
                      <View key={index} style={[S.enhancedTrendCard, { borderWidth: 1, borderColor: cardBorderColor, backgroundColor: isDarkMode ? 'rgba(255,255,255,0.03)' : '#FAFAFA' }]}>
                        <View style={S.trendCardHeader}>
                          <View style={S.trendNameContainer}>
                            <Text style={[E.subheading, { fontSize: 15, letterSpacing: 1 }]}>{trend.name}</Text>
                            {trend.seasonality && (
                              <View style={[E.pill, { borderColor: theme.warning, backgroundColor: isDarkMode ? 'rgba(221,184,124,0.15)' : '#FFF4E6' }]}>
                                <Text style={[E.pillTxt, { color: theme.warning }]}>{trend.seasonality.toUpperCase()}</Text>
                              </View>
                            )}
                          </View>
                          {trend.match && (
                            <View style={{ alignItems: 'flex-end' }}>
                              <Text style={[E.statNum, { color: theme.success, fontSize: 20 }]}>
                                {Math.round(trend.match * 100)}%
                              </Text>
                              <View style={[S.matchProgressContainer]}>
                                <View style={[E.progressTrack, { width: 80 }]}>
                                  <View
                                    style={[E.progressFill, { width: `${trend.match * 100}%`, backgroundColor: theme.success }]}
                                  />
                                </View>
                              </View>
                            </View>
                          )}
                        </View>

                        {trend.description && (
                          <View style={[S.trendDescriptionContainer, { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                            <Text style={E.bodySmall}>{trend.description}</Text>
                          </View>
                        )}

                        <View style={[S.trendFooter, { borderTopWidth: 1, borderTopColor: hairlineColor, marginTop: 8, paddingTop: 8 }]}>
                          <View style={E.chipWrap}>
                            {trend.category && (
                              <View style={E.chip}>
                                <Text style={E.chipTxt}>{trend.category.toUpperCase()}</Text>
                              </View>
                            )}
                            {trend.year && (
                              <View style={E.chip}>
                                <Text style={E.chipTxt}>{String(trend.year)}</Text>
                              </View>
                            )}
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                <View style={E.emptyWrap}>
                  <TrendingUpIcon size={48} color={isDarkMode ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)'} />
                  <Text style={[E.emptyTitle, { marginTop: 16 }]}>NO TREND DATA</Text>
                  <Text style={E.emptySub}>Trend analysis will appear here once available</Text>
                </View>
              );
            })()}
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* AI Chat Modal */}
      <AIChatModal
        visible={showChatModal}
        onClose={() => setShowChatModal(false)}
        outfitId={outfitIdentifier}
        outfitData={outfit}
        photoBase64={photoBase64}
      />

      {/* Off-screen share card — captured by view-shot on share tap */}
      {outfit && (
        <View pointerEvents="none" style={{ position: 'absolute', opacity: 0 }}>
          <ShareCard ref={shareCardRef} outfit={outfit} />
        </View>
      )}
    </SafeAreaView>
    </ErrorBoundary>
  );
};

const S = StyleSheet.create({
  scrollContent: {
    paddingBottom: 24,
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    height: 450,
  },
  outfitImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  actionButtons: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    flexDirection: 'row',
  },
  actionButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  analysisContainer: {
    padding: 20,
  },
  section: {
    marginBottom: 24,
  },
  colorPalette: {
    flexDirection: 'row',
    marginTop: 8,
  },
  colorSwatch: {
    width: 40,
    height: 40,
    marginRight: 12,
  },
  scoreColorRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
    alignItems: 'stretch',
  },
  scoreCard: {
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 110,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  scoreValueContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  colorsCard: {
    flex: 1,
    padding: 12,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  elementsCard: {
    alignSelf: 'flex-start',
    minWidth: 110,
    padding: 12,
    marginBottom: 10,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  colorSwatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 10,
    marginBottom: 6,
  },
  colorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    marginRight: 5,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  insightItem: {
    marginBottom: 16,
    paddingBottom: 16,
  },
  insightContent: {
    paddingLeft: 0,
  },
  harmonyContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  harmonyBarContainer: {
    flex: 1,
    height: 2,
    overflow: 'hidden',
    marginLeft: 8,
    marginRight: 8,
  },
  harmonyBar: {
    height: '100%',
  },
  impressionCard: {
    padding: 16,
    marginBottom: 16,
    alignItems: 'flex-start',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  quickAnalysisContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 8,
    gap: 12,
  },
  analysisButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  analysisButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  analysisIconContainer: {
    marginRight: 12,
  },
  trendIconWrapper: {
    position: 'relative',
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  trendBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: 'white',
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  analysisButtonText: {
    flex: 1,
  },
  analysisButtonIndicator: {
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Modal
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    minHeight: 72,
  },
  trendModalHeader: {},
  modalBackButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  modalHeaderCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalIconContainer: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  modalCloseButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  modalContent: {
    padding: 20,
    paddingBottom: 40,
  },
  enhancedModalContent: {
    gap: 24,
  },
  trendsOverview: {
    flexDirection: 'row',
    gap: 12,
  },
  overviewCard: {
    flex: 1,
    padding: 20,
    alignItems: 'center',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  trendsSection: {
    gap: 16,
  },
  enhancedTrendCard: {
    padding: 20,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  trendCardHeader: {
    marginBottom: 12,
  },
  trendNameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  matchProgressContainer: {
    width: 80,
    marginTop: 4,
  },
  trendDescriptionContainer: {
    padding: 16,
    marginBottom: 12,
  },
  trendFooter: {},

  // Overall Appeal Card
  overallAppealCard: {
    padding: 20,
    marginBottom: 16,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  cardPositives: {
    marginTop: 12,
  },
  cardIllustration: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    opacity: 0.6,
  },

  // Wardrobe items section
  wardrobeItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  wardrobeItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  wardrobeColorDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginRight: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  wardrobeItemRight: {
    flexDirection: 'row',
    gap: 6,
  },
});

export default OutfitDetailsScreen;
