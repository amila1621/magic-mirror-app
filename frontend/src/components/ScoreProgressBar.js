import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { COLORS } from '../constants/colors';

/**
 * ScoreProgressBar — Animated score bar (0–10)
 * @param {number} score - Score value 0-10
 * @param {number} maxScore - Max value (default 10)
 * @param {string} color - Bar fill color
 * @param {string} label - Left-side label text
 * @param {boolean} animated - Animate on mount (default true)
 * @param {boolean} showValue - Show numeric value on right (default true)
 * @param {object} style - Optional container style override
 */
const ScoreProgressBar = ({
  score = 0,
  maxScore = 10,
  color = COLORS.primary,
  label,
  animated = true,
  showValue = true,
  style,
}) => {
  const animWidth = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const target = Math.min(score / maxScore, 1);
    if (animated) {
      Animated.timing(animWidth, {
        toValue: target,
        duration: 700,
        delay: 150,
        useNativeDriver: false, // required for width animations
      }).start();
    } else {
      animWidth.setValue(target);
    }
  }, [score, maxScore]);

  const barWidth = animWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text style={styles.label} numberOfLines={1}>{label}</Text>
      )}
      <View style={styles.track}>
        <Animated.View style={[styles.fill, { width: barWidth, backgroundColor: color }]} />
      </View>
      {showValue && (
        <Text style={styles.value}>{Number(score).toFixed(1)}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  label:     { flex: 1.2, fontSize: 14, color: COLORS.text?.secondary || '#757575', marginRight: 8 },
  track:     { flex: 2, height: 10, backgroundColor: COLORS.lightGray || '#F5F5F5', borderRadius: 5, overflow: 'hidden' },
  fill:      { height: '100%', borderRadius: 5 },
  value:     { width: 34, textAlign: 'right', fontSize: 14, color: COLORS.text?.primary || '#333333', fontWeight: '700', marginLeft: 8 },
});

export default ScoreProgressBar;
