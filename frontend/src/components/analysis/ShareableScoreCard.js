import React, { useRef, useImperativeHandle, forwardRef } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import ViewShot from 'react-native-view-shot';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import { COLORS } from '../../constants/colors';
import { getLevelFromScore } from '../../utils/styleLevel';

const LEVEL_ICONS = {
  'Style Beginner':    'eye-outline',
  'Getting There':     'trending-up',
  'Style Aware':       'star-outline',
  'Confident Dresser': 'star-half-full',
  'Style Sharp':       'star',
  'Mirror Approved':   'crown',
};

const getTagline = (score) => {
  if (score >= 9)   return 'Mirror approved — flawless look';
  if (score >= 7.5) return 'Seriously impressive style';
  if (score >= 6.5) return 'Strong look, well executed';
  if (score >= 5)   return 'Good foundation, keep refining';
  return 'Room to grow — keep styling';
};

const ShareableScoreCard = forwardRef(({ analysisResults }, ref) => {
  const cardRef = useRef();

  useImperativeHandle(ref, () => ({
    triggerShare: handleShare,
  }));

  const score         = analysisResults?.overall_score ?? 0;
  const tone          = analysisResults?.tone || [];
  const keywords      = analysisResults?.keywords || [];
  const occasion      = analysisResults?.occasion || null;
  const styleCategory = analysisResults?.style?.category || null;

  const colorHarmony = analysisResults?.colors?.harmony_rating != null
    ? Math.round(analysisResults.colors.harmony_rating * 100)
    : null;

  const level     = getLevelFromScore(score);
  const levelIcon = LEVEL_ICONS[level.name] || 'star-outline';
  const displayScore = typeof score === 'number' ? score.toFixed(1) : String(score);
  const tagline   = getTagline(score);

  const tags = [...tone, ...keywords]
    .filter(Boolean)
    .filter((t, i, arr) => arr.indexOf(t) === i)
    .slice(0, 4);

  const fmt = (str) =>
    str.replace(/_/g, ' ')
       .split(' ')
       .map(w => w.charAt(0).toUpperCase() + w.slice(1))
       .join(' ');

  const handleShare = async () => {
    try {
      const uri = await cardRef.current.capture();
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: 'Share your outfit score',
        });
      } else {
        const { status } = await MediaLibrary.requestPermissionsAsync();
        if (status === 'granted') {
          await MediaLibrary.saveToLibraryAsync(uri);
          Alert.alert('Saved', 'Score card saved to your camera roll.');
        }
      }
    } catch {
      Alert.alert('Error', 'Could not share score card.');
    }
  };

  // Rendered off-screen — only used as a capture target for sharing
  return (
    <ViewShot
      ref={cardRef}
      options={{ format: 'png', quality: 1.0 }}
      style={styles.shotContainer}
    >
      <View style={styles.brandedCard}>
        <View style={styles.accentStrip} />
        <View style={styles.cardInner}>
          <View style={styles.brandRow}>
            <MaterialCommunityIcons name="star-circle-outline" size={13} color={COLORS.primary} />
            <Text style={styles.brandName}>MagicMirror</Text>
            <View style={styles.brandDot} />
            <Text style={styles.brandSub}>AI Fashion Analysis</Text>
          </View>

          <View style={styles.scoreRing}>
            <View style={styles.scoreRingInner}>
              <Text style={styles.scoreNumber}>{displayScore}</Text>
              <Text style={styles.scoreDenom}>/10</Text>
            </View>
          </View>

          <Text style={styles.tagline}>{tagline}</Text>

          <View style={styles.levelBadge}>
            <MaterialCommunityIcons name={levelIcon} size={14} color={COLORS.gold} />
            <Text style={styles.levelName}>{level.name}</Text>
          </View>

          {(colorHarmony !== null || styleCategory || occasion) && (
            <View style={styles.statsRow}>
              {colorHarmony !== null && (
                <View style={styles.statItem}>
                  <Text style={styles.statValue}>{colorHarmony}%</Text>
                  <Text style={styles.statLabel}>Color Harmony</Text>
                </View>
              )}
              {colorHarmony !== null && styleCategory && <View style={styles.statSep} />}
              {styleCategory && (
                <View style={styles.statItem}>
                  <Text style={styles.statValue} numberOfLines={1}>{fmt(styleCategory)}</Text>
                  <Text style={styles.statLabel}>Style</Text>
                </View>
              )}
              {(colorHarmony !== null || styleCategory) && occasion && <View style={styles.statSep} />}
              {occasion && (
                <View style={styles.statItem}>
                  <Text style={styles.statValue} numberOfLines={1}>{fmt(occasion)}</Text>
                  <Text style={styles.statLabel}>Occasion</Text>
                </View>
              )}
            </View>
          )}

          {tags.length > 0 && (
            <View style={styles.tagsRow}>
              {tags.map((tag, i) => (
                <View key={i} style={styles.tag}>
                  <Text style={styles.tagText}>{fmt(String(tag))}</Text>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.footerText}>magicmirror.live</Text>
        </View>
      </View>
    </ViewShot>
  );
});

const styles = StyleSheet.create({
  shotContainer: {
    width: 320,
    borderRadius: 14,
    overflow: 'hidden',
  },
  brandedCard: {
    backgroundColor: COLORS.accent,
    borderRadius: 14,
    overflow: 'hidden',
  },
  accentStrip: {
    height: 4,
    backgroundColor: COLORS.primary,
    width: '100%',
  },
  cardInner: {
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  brandName: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  brandDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  brandSub: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 0.3,
  },
  scoreRing: {
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 3,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    marginTop: 4,
  },
  scoreRingInner: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  scoreNumber: {
    fontSize: 48,
    fontWeight: '900',
    color: COLORS.text.inverse,
    lineHeight: 54,
    letterSpacing: -1,
  },
  scoreDenom: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.4)',
    marginBottom: 6,
  },
  tagline: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: -2,
  },
  levelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.gold,
    backgroundColor: `${COLORS.gold}20`,
  },
  levelName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.gold,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 2,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.15)',
    width: '100%',
    justifyContent: 'center',
  },
  statItem: { alignItems: 'center' },
  statSep: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  statValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text.inverse,
    maxWidth: 90,
    textAlign: 'center',
  },
  statLabel: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.45)',
    marginTop: 2,
    textAlign: 'center',
  },
  tagsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'center',
    marginTop: 2,
  },
  tag: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  tagText: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '500',
  },
  footerText: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.25)',
    letterSpacing: 0.8,
    marginTop: 4,
  },
});

export default ShareableScoreCard;
