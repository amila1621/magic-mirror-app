import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  ActivityIndicator, TouchableOpacity
} from 'react-native';
import { COLORS } from '../../constants/colors';
import userApi from '../../api/userApi';
import AppHeader from '../../components/common/AppHeader';

const WeeklyReportScreen = ({ navigation }) => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    userApi.getWeeklyReport()
      .then(res => setReport(res.data))
      .catch(() => setReport({ has_data: false }))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  if (!report?.has_data) {
    return (
      <View style={styles.container}>
        <AppHeader title="Weekly Report" onBackPress={() => navigation.goBack()} />
        <View style={styles.emptyState}>
          <Text style={styles.emptyEmoji}>📊</Text>
          <Text style={styles.emptyTitle}>No data yet this week</Text>
          <Text style={styles.emptySub}>Analyse at least one outfit to see your weekly report.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppHeader title="Weekly Report" onBackPress={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content}>

        <Text style={styles.heading}>This Week's Highlights</Text>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statEmoji}>📸</Text>
            <Text style={styles.statValue}>{report.outfits_analysed}</Text>
            <Text style={styles.statLabel}>Outfits Analysed</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statEmoji}>⭐</Text>
            <Text style={styles.statValue}>{report.average_score}/10</Text>
            <Text style={styles.statLabel}>Average Score</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statEmoji}>🔥</Text>
            <Text style={styles.statValue}>{report.current_streak}</Text>
            <Text style={styles.statLabel}>Day Streak</Text>
          </View>
        </View>

        <View style={styles.highlightCard}>
          <Text style={styles.highlightLabel}>🏆 Best Score This Week</Text>
          <Text style={styles.highlightValue}>{report.best_score}/10</Text>
        </View>

        {report.most_used_color && (
          <View style={styles.highlightCard}>
            <Text style={styles.highlightLabel}>🎨 Your Color This Week</Text>
            <Text style={styles.highlightValue}>
              {report.most_used_color.charAt(0).toUpperCase() + report.most_used_color.slice(1)}
            </Text>
          </View>
        )}

        {report.weekly_tip && (
          <View style={styles.tipCard}>
            <Text style={styles.tipLabel}>💡 Tip for Next Week</Text>
            <Text style={styles.tipText}>{report.weekly_tip}</Text>
          </View>
        )}

      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: COLORS.background },
  content: { padding: 20, gap: 16 },
  heading: { fontSize: 22, fontWeight: '800', color: COLORS.text.primary, marginBottom: 8 },
  statsRow: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1, backgroundColor: COLORS.white, borderRadius: 16,
    padding: 16, alignItems: 'center', gap: 6,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 2,
  },
  statEmoji: { fontSize: 24 },
  statValue: { fontSize: 18, fontWeight: '800', color: COLORS.text.primary },
  statLabel: { fontSize: 11, color: COLORS.text.secondary, textAlign: 'center' },
  highlightCard: {
    backgroundColor: COLORS.white, borderRadius: 16, padding: 20,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06, shadowRadius: 8, elevation: 2,
  },
  highlightLabel: { fontSize: 14, color: COLORS.text.secondary, marginBottom: 6 },
  highlightValue: { fontSize: 28, fontWeight: '800', color: COLORS.text.primary },
  tipCard: {
    backgroundColor: 'rgba(196,75,140,0.08)',
    borderRadius: 16, padding: 20,
    borderLeftWidth: 4, borderLeftColor: COLORS.primary,
  },
  tipLabel: { fontSize: 14, fontWeight: '700', color: COLORS.primary, marginBottom: 10 },
  tipText: { fontSize: 16, color: COLORS.text.primary, lineHeight: 24 },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32, gap: 12 },
  emptyEmoji: { fontSize: 48 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: COLORS.text.primary },
  emptySub: { fontSize: 15, color: COLORS.text.secondary, textAlign: 'center', lineHeight: 22 },
});

export default WeeklyReportScreen;
