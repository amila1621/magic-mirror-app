import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView
} from 'react-native';
import { COLORS } from '../../constants/colors';

const WardrobeStats = ({ stats }) => {
  if (!stats) return null;

  const statItems = [
    {
      label: 'Total Items',
      value: stats.total_items || 0,
      icon: '👔'
    },
    {
      label: 'Favorites',
      value: stats.favorites_count || 0,
      icon: '❤️'
    },
    {
      label: 'Categories',
      value: stats.categories_count || 0,
      icon: '📁'
    },
    {
      label: 'Colors',
      value: stats.colors_count || 0,
      icon: '🎨'
    }
  ];

  const renderStatItem = (item, index) => (
    <View key={index} style={styles.statItem}>
      <Text style={styles.statIcon}>{item.icon}</Text>
      <Text style={styles.statValue}>{item.value}</Text>
      <Text style={styles.statLabel}>{item.label}</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.statsContainer}
      >
        {statItems.map(renderStatItem)}
      </ScrollView>

      {/* Most Common Category */}
      {stats.most_common_category && (
        <View style={styles.insightContainer}>
          <Text style={styles.insightText}>
            Most common: <Text style={styles.insightHighlight}>{stats.most_common_category}</Text>
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statsContainer: {
    paddingHorizontal: 4,
  },
  statItem: {
    alignItems: 'center',
    marginHorizontal: 12,
    minWidth: 60,
  },
  statIcon: {
    fontSize: 24,
    marginBottom: 8,
  },
  statValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.primary,
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  insightContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
  },
  insightText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    textAlign: 'center',
  },
  insightHighlight: {
    color: COLORS.primary,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
});

export default WardrobeStats;