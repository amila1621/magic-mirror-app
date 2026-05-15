import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getLevelFromScore, getProgressToNextLevel, STYLE_LEVELS } from '../../utils/styleLevel';
import { COLORS } from '../../constants/colors';

const StyleLevelBadge = ({ averageScore, showProgress = false }) => {
  const level = getLevelFromScore(averageScore);
  const progress = getProgressToNextLevel(averageScore);
  const isMaxLevel = level.id === STYLE_LEVELS.length;

  return (
    <View style={styles.container}>
      <View style={styles.badge}>
        <MaterialCommunityIcons name="star-circle-outline" size={15} color={COLORS.primary} />
        <Text style={styles.levelName}>{level.name}</Text>
      </View>

      {showProgress && !isMaxLevel && (
        <View style={styles.progressContainer}>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.progressText}>{progress}% to next level</Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: 8, marginBottom: 12 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryPale,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  levelName: { fontSize: 13, fontWeight: '600', color: COLORS.primary },
  progressContainer: { width: 160, gap: 4 },
  progressBar: {
    height: 4,
    backgroundColor: COLORS.lightGray,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: COLORS.primary,
  },
  progressText: { fontSize: 11, color: COLORS.text.secondary, textAlign: 'center' },
});

export default StyleLevelBadge;
