import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { COLORS } from '../../constants/colors';
import useStreakStore from '../../store/zustand/streakStore';

const MilestoneCelebration = () => {
  const { isNewMilestone, milestoneValue, clearMilestone } = useStreakStore();
  const scaleAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isNewMilestone) {
      Animated.spring(scaleAnim, {
        toValue: 1,
        tension: 50,
        friction: 7,
        useNativeDriver: true,
      }).start();
    } else {
      scaleAnim.setValue(0);
    }
  }, [isNewMilestone]);

  if (!isNewMilestone) return null;

  return (
    <Modal transparent animationType="fade" visible={isNewMilestone}>
      <View style={styles.overlay}>
        <Animated.View style={[styles.card, { transform: [{ scale: scaleAnim }] }]}>
          <Text style={styles.emoji}>🔥</Text>
          <Text style={styles.title}>{milestoneValue}-Day Streak!</Text>
          <Text style={styles.subtitle}>
            You've analysed your outfit {milestoneValue} days in a row.{'\n'}
            Keep it up!
          </Text>
          <TouchableOpacity style={styles.button} onPress={clearMilestone}>
            <Text style={styles.buttonText}>Keep Going 💪</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: COLORS.white,
    padding: 32,
    alignItems: 'center',
    marginHorizontal: 32,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.10)',
  },
  emoji: { fontSize: 64, marginBottom: 16 },
  title: {
    fontSize: 40,
    fontWeight: '200',
    color: COLORS.text.primary,
    marginBottom: 12,
    textAlign: 'center',
    letterSpacing: 2,
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  button: {
    backgroundColor: '#FF9600',
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  buttonText: {
    color: COLORS.white,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
});

export default MilestoneCelebration;
