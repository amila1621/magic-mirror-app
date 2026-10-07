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
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  levelName: { fontSize: 11, fontWeight: '600', letterSpacing: 0.3, color: COLORS.primary, textTransform: 'uppercase' },
  progressContainer: { width: 160, gap: 4 },
  progressBar: {
    height: 2,
    backgroundColor: COLORS.lightGray,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  progressText: { fontSize: 8, fontWeight: '700', letterSpacing: 1, color: COLORS.text.secondary, textAlign: 'center', textTransform: 'uppercase' },
});

export default StyleLevelBadge;
