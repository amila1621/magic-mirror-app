import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator, Animated,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import wardrobeApi from '../../api/wardrobeApi';
import { useTheme } from '../../utils/ThemeContext';

const MISSION_CONFIG = {
  wear_forgotten: {
    icon: 'hanger',
    colorKey: 'gold',
    paleKey: 'goldPale',
    label: 'WARDROBE RESCUE',
    cta: 'Open Wardrobe',
    nudge: 'Pick a forgotten piece from your wardrobe and wear it today.',
    encourage: (rem) => rem === 1 ? 'One more piece to rescue — keep going!' : `${rem} more pieces to wear — great start!`,
  },
  add_items: {
    icon: 'camera-outline',
    colorKey: 'primary',
    paleKey: 'primaryPale',
    label: 'STYLE CHALLENGE',
    cta: 'Analyse an Outfit',
    nudge: 'Snap your outfit to start your style challenge — it only takes a second.',
    encourage: (rem) => rem === 1 ? 'Almost there — one more outfit to analyse!' : `${rem} more outfits to go, keep snapping!`,
  },
  rotate_wardrobe: {
    icon: 'rotate-3d-variant',
    colorKey: 'primary',
    paleKey: 'primaryPale',
    label: 'MIX IT UP',
    cta: 'Open Wardrobe',
    nudge: "Try a combination you haven't worn before and mix things up.",
    encourage: (rem) => rem === 1 ? "One more mix and you're done!" : `${rem} more outfit combos to try!`,
  },
  maintain_streak: {
    icon: 'lightning-bolt',
    colorKey: 'accent',
    paleKey: 'accentPale',
    label: 'STREAK MISSION',
    cta: 'Analyse Today',
    nudge: "Analyse today's outfit to keep your streak alive.",
    encourage: (rem) => rem === 1 ? "One more day — don't break the chain!" : `${rem} more days to hit your goal!`,
  },
};

const WardrobeMissionCard = ({ onNavigateToWardrobe, onNavigateToCamera, horizontalPadding = 20 }) => {
  const { theme, isDarkMode } = useTheme();
  const [mission, setMission] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const progressAnim = useState(new Animated.Value(0))[0];

  useEffect(() => {
    wardrobeApi.getWardrobeMission()
      .then(res => setMission(res.data))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!mission) return;
    const pct = mission.target > 0 ? Math.min(1, mission.progress / mission.target) : 0;
    Animated.timing(progressAnim, {
      toValue: pct,
      duration: 900,
      delay: 300,
      useNativeDriver: false,
    }).start();
  }, [mission]);

  if (loading) {
    return (
      <View style={[styles.card, { marginHorizontal: horizontalPadding, backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ActivityIndicator size="small" color={theme.primary} />
      </View>
    );
  }

  if (error || !mission) return null;

  const config = MISSION_CONFIG[mission.type] || MISSION_CONFIG.maintain_streak;
  const missionColor = theme[config.colorKey];
  const missionPale = theme[config.paleKey];
  const isComplete = mission.progress >= mission.target;
  const isNotStarted = mission.progress === 0;
  const remaining = Math.max(0, mission.target - mission.progress);
  const activeColor = isComplete ? theme.success : missionColor;

  const handleCta = () => {
    if (mission.type === 'add_items' || mission.type === 'maintain_streak') {
      onNavigateToCamera?.();
    } else {
      onNavigateToWardrobe?.();
    }
  };

  return (
    <TouchableOpacity
      style={[
        styles.card,
        {
          marginHorizontal: horizontalPadding,
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
      onPress={handleCta}
      activeOpacity={0.88}
    >
      {/* Top accent line — visual fingerprint of state/mission type */}
    

      {/* Faded background icon — editorial texture layer */}
      <MaterialCommunityIcons
        name={config.icon}
        size={86}
        color={missionColor}
        style={[styles.bgIcon, { opacity: isDarkMode ? 0.07 : 0.06 }]}
      />

      <View style={styles.body}>

        {/* Label row */}
        <View style={styles.labelRow}>
          <Text style={[styles.missionLabel, { color: activeColor }]}>
            {isComplete ? 'COMPLETE' : config.label}
          </Text>
          {isComplete && (
            <View style={[styles.checkBadge, { backgroundColor: theme.success }]}>
              <MaterialCommunityIcons name="check" size={11} color="#fff" />
            </View>
          )}
        </View>

        {/* Title */}
        <Text style={[styles.title, { color: theme.text.primary }]} numberOfLines={2}>
          {mission.title}
        </Text>

        {/* State-aware message */}
        {isNotStarted && (
          <View style={[styles.nudgeBox, { backgroundColor: missionPale }]}>
            <MaterialCommunityIcons name="information-outline" size={13} color={missionColor} />
            <Text style={[styles.nudgeText, { color: missionColor }]}>{config.nudge}</Text>
          </View>
        )}

        {!isNotStarted && !isComplete && (
          <Text style={[styles.encourageText, { color: theme.text.secondary }]}>
            {config.encourage(remaining)}
          </Text>
        )}

        {isComplete && mission.reward_message && (
          <View style={[styles.rewardRow, { backgroundColor: missionPale }]}>
            <Text style={[styles.rewardText, { color: missionColor }]} numberOfLines={2}>
              {mission.reward_message}
            </Text>
          </View>
        )}

        {/* Progress bar */}
        <View style={styles.progressSection}>
          <View style={[styles.progressTrack, {
            backgroundColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
          }]}>
            <Animated.View
              style={[
                styles.progressFill,
                {
                  backgroundColor: activeColor,
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>

          {!isNotStarted && !isComplete && (
            <View style={styles.progressMeta}>
              <Text style={[styles.progressText, { color: theme.text.secondary }]}>
                {mission.progress} of {mission.target} done
              </Text>
              <TouchableOpacity
                style={[styles.ctaChip, { backgroundColor: missionPale }]}
                onPress={handleCta}
                activeOpacity={0.75}
              >
                <Text style={[styles.ctaChipText, { color: missionColor }]}>{config.cta}</Text>
                <MaterialCommunityIcons name="chevron-right" size={13} color={missionColor} />
              </TouchableOpacity>
            </View>
          )}

          {isComplete && (
            <Text style={[styles.completeText, { color: theme.success }]}>
              Mission complete ✓
            </Text>
          )}
        </View>

        {/* Full-width CTA — not-started state only */}
        {isNotStarted && (
          <TouchableOpacity
            style={[styles.ctaButton, { backgroundColor: activeColor }]}
            onPress={handleCta}
            activeOpacity={0.82}
          >
            <Text style={styles.ctaButtonText}>{config.cta}</Text>
            <MaterialCommunityIcons name="arrow-right" size={15} color="#fff" />
          </TouchableOpacity>
        )}

      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    marginVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowColor: '#1C1428',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  // 3px top accent line — the visual fingerprint
  accentLine: {
    height: 3,
    width: '100%',
  },
  // Large faded icon behind content — editorial texture
  bgIcon: {
    position: 'absolute',
    right: -8,
    bottom: -6,
  },
  body: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  missionLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
  },
  checkBadge: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.1,
    lineHeight: 22,
  },
  nudgeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  nudgeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  encourageText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  progressSection: {
    gap: 8,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  progressMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  progressText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  completeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  ctaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  ctaChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rewardRow: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rewardText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 2,
  },
  ctaButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
});

export default WardrobeMissionCard;
