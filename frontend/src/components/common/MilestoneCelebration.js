import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { useTheme } from '../../utils/ThemeContext';
import useStreakStore from '../../store/zustand/streakStore';

const MilestoneCelebration = () => {
  const { theme } = useTheme();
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
        <Animated.View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, transform: [{ scale: scaleAnim }] }]}>
          <Text style={styles.emoji}>🔥</Text>
          <Text style={[styles.title, { color: theme.text.primary }]}>{milestoneValue}-Day Streak!</Text>
          <Text style={[styles.subtitle, { color: theme.text.secondary }]}>
            You've analysed your outfit {milestoneValue} days in a row.{'\n'}
            Keep it up!
          </Text>
          <TouchableOpacity style={[styles.button, { backgroundColor: theme.gold }]} onPress={clearMilestone}>
            <Text style={[styles.buttonText, { color: theme.text.inverse }]}>Keep Going 💪</Text>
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
    padding: 32,
    alignItems: 'center',
    marginHorizontal: 32,
    borderWidth: 1,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  emoji: { fontSize: 64, marginBottom: 16 },
  title: {
    fontSize: 40,
    fontWeight: '600',
    marginBottom: 12,
    textAlign: 'center',
    letterSpacing: 0,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
  },
  button: {
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 8,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
});

export default MilestoneCelebration;
