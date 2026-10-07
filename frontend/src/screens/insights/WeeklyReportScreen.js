import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  ActivityIndicator, TouchableOpacity
} from 'react-native';
import { COLORS } from '../../constants/colors';
import userApi from '../../api/userApi';
import AppHeader from '../../components/common/AppHeader';
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';

const WeeklyReportScreen = ({ navigation }) => {
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    userApi.getWeeklyReport()
      .then(res => setReport(res.data))
      .catch(() => setReport({ has_data: false }))
      .finally(() => setLoading(false));
  }, []);

  const hairlineColor = isDarkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.10)';

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!report?.has_data) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader title="Weekly Report" onBackPress={() => navigation.goBack()} />
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>📊</Text>
          <Text style={[styles.emptyTitle, { color: theme.text.primary }]}>NO DATA YET THIS WEEK</Text>
          <Text style={[E.bodySmall, { color: theme.text.secondary, textAlign: 'center' }]}>
            Analyse at least one outfit to see your weekly report.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader title="Weekly Report" onBackPress={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>

        <Text style={[styles.heading, { color: theme.text.secondary }]}>THIS WEEK'S HIGHLIGHTS</Text>

        <View style={styles.statsRow}>
          <View style={[styles.statCard, {
            backgroundColor: theme.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
          }]}>
            <Text style={styles.statEmoji}>📸</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>{report.outfits_analysed}</Text>
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>ANALYSED</Text>
          </View>
          <View style={[styles.statCard, {
            backgroundColor: theme.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
          }]}>
            <Text style={styles.statEmoji}>⭐</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>{report.average_score}/10</Text>
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>AVG SCORE</Text>
          </View>
          <View style={[styles.statCard, {
            backgroundColor: theme.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
          }]}>
            <Text style={styles.statEmoji}>🔥</Text>
            <Text style={[styles.statValue, { color: theme.text.primary }]}>{report.current_streak}</Text>
            <Text style={[styles.statLabel, { color: theme.text.secondary }]}>DAY STREAK</Text>
          </View>
        </View>

        <View style={[styles.highlightCard, {
          backgroundColor: theme.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: hairlineColor,
        }]}>
          <Text style={[styles.highlightLabel, { color: theme.text.secondary }]}>BEST SCORE THIS WEEK</Text>
          <Text style={[styles.highlightValue, { color: theme.text.primary }]}>{report.best_score}/10</Text>
        </View>

        {report.most_used_color && (
          <View style={[styles.highlightCard, {
            backgroundColor: theme.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: hairlineColor,
          }]}>
            <Text style={[styles.highlightLabel, { color: theme.text.secondary }]}>YOUR COLOR THIS WEEK</Text>
            <Text style={[styles.highlightValue, { color: theme.text.primary }]}>
              {report.most_used_color.charAt(0).toUpperCase() + report.most_used_color.slice(1)}
            </Text>
          </View>
        )}

        {report.weekly_tip && (
          <View style={[styles.tipCard, {
            backgroundColor: isDarkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.primary,
          }]}>
            <Text style={[styles.tipLabel, { color: theme.primary }]}>TIP FOR NEXT WEEK</Text>
            <Text style={[E.body, { color: theme.text.primary }]}>{report.weekly_tip}</Text>
          </View>
        )}

      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 20, gap: 2 },
  heading: { fontSize: 9, fontWeight: '800', letterSpacing: 2.5, marginBottom: 12 },
  statsRow: { flexDirection: 'row', gap: 2 },
  statCard: {
    flex: 1,
    padding: 16, alignItems: 'center', gap: 6,
  },
  statEmoji: { fontSize: 20 },
  statValue: { fontSize: 22, fontWeight: '200', letterSpacing: 1 },
  statLabel: { fontSize: 8, fontWeight: '700', letterSpacing: 1.5, textAlign: 'center' },
  highlightCard: {
    padding: 20,
  },
  highlightLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 2, marginBottom: 8 },
  highlightValue: { fontSize: 36, fontWeight: '200', letterSpacing: -1 },
  tipCard: {
    padding: 20,
  },
  tipLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 2, marginBottom: 10 },
  tipText: { lineHeight: 22 },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 16 },
  emptyEmoji: { fontSize: 40 },
  emptyTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 2.5, textAlign: 'center' },
  emptySub: { textAlign: 'center', lineHeight: 20 },
});

export default WeeklyReportScreen;
