import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import wardrobeApi from '../../api/wardrobeApi';

const MISSION_ICONS = {
  wear_forgotten: 'hanger',
  add_items: 'camera-outline',
  rotate_wardrobe: 'rotate-3d-variant',
  maintain_streak: 'lightning-bolt',
};

const WardrobeMissionCard = ({ onNavigateToWardrobe }) => {
  const [mission, setMission] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    wardrobeApi.getWardrobeMission()
      .then(res => setMission(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <View style={styles.loadingCard}>
        <ActivityIndicator size="small" color={COLORS.primary} />
      </View>
    );
  }

  if (!mission) return null;

  const progressPercent = mission.target > 0
    ? Math.min(100, Math.round((mission.progress / mission.target) * 100))
    : 0;

  const isComplete = progressPercent >= 100;
  const iconName = MISSION_ICONS[mission.type] || 'star-outline';

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name={iconName} size={20} color={COLORS.primary} />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.label}>THIS WEEK'S MISSION</Text>
          <Text style={styles.title}>{mission.title}</Text>
        </View>
      </View>

      <Text style={styles.description}>{mission.description}</Text>

      <View style={styles.progressSection}>
        <View style={styles.progressBar}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
        <Text style={styles.progressText}>
          {mission.progress}/{mission.target}
        </Text>
      </View>

      {isComplete ? (
        <View style={styles.completedBanner}>
          <MaterialCommunityIcons name="check-circle-outline" size={16} color={COLORS.primary} />
          <Text style={styles.completedText}>{mission.reward_message}</Text>
        </View>
      ) : (
        <TouchableOpacity style={styles.actionButton} onPress={onNavigateToWardrobe}>
          <Text style={styles.actionButtonText}>View Wardrobe</Text>
          <MaterialCommunityIcons name="arrow-right" size={16} color={COLORS.primary} />
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginVertical: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
    borderWidth: 1,
    borderColor: COLORS.border || 'rgba(184, 126, 168, 0.15)',
  },
  loadingCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 20,
    marginHorizontal: 16,
    marginVertical: 8,
    alignItems: 'center',
  },
  header: { flexDirection: 'row', gap: 12, marginBottom: 12, alignItems: 'flex-start' },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.primaryPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1 },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted || COLORS.text.secondary,
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  title: { fontSize: 15, fontWeight: '700', color: COLORS.text.primary },
  description: {
    fontSize: 13,
    color: COLORS.text.secondary,
    lineHeight: 19,
    marginBottom: 14,
  },
  progressSection: { gap: 6, marginBottom: 14 },
  progressBar: {
    height: 6,
    backgroundColor: COLORS.lightGray,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 3,
  },
  progressText: {
    fontSize: 12,
    color: COLORS.text.secondary,
    fontWeight: '600',
  },
  completedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryPale,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  completedText: { fontSize: 13, color: COLORS.primary, fontWeight: '600', flex: 1 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  actionButtonText: { fontSize: 13, color: COLORS.primary, fontWeight: '600' },
});

export default WardrobeMissionCard;
