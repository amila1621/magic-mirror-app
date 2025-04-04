// src/components/insights/StyleMatch.js
import React from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';

const StyleMatch = ({ styleData, trendsData = [] }) => {
  if (!styleData) return null;
  
  const { category, match, elements = [] } = styleData;
  
  // Format match score as percentage
  const matchPercentage = match ? Math.round(match * 100) : null;
  
  // Determine match quality text and color
  const getMatchQuality = (percentage) => {
    if (percentage >= 90) return { text: 'Excellent Match', color: colors.success };
    if (percentage >= 75) return { text: 'Good Match', color: colors.primary };
    if (percentage >= 60) return { text: 'Fair Match', color: colors.warning };
    return { text: 'Needs Improvement', color: colors.error };
  };
  
  const matchQuality = matchPercentage ? getMatchQuality(matchPercentage) : null;
  
  // Format category name for display
  const formatCategory = (category) => {
    return category
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Style Analysis</Text>
      
      {/* Style Category */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Style Category</Text>
        <View style={styles.categoryContainer}>
          <Text style={styles.categoryText}>
            {formatCategory(category)}
          </Text>
        </View>
      </View>
      
      {/* Match Score */}
      {matchPercentage && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Style Match</Text>
          <View style={styles.matchContainer}>
            <View style={styles.matchBarContainer}>
              <View 
                style={[
                  styles.matchBar, 
                  { width: `${matchPercentage}%`, backgroundColor: matchQuality.color }
                ]}
              />
            </View>
            <Text style={styles.matchPercentage}>{matchPercentage}%</Text>
          </View>
          <Text style={[styles.matchQuality, { color: matchQuality.color }]}>
            {matchQuality.text}
          </Text>
        </View>
      )}
      
      {/* Style Elements */}
      {elements.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Key Elements</Text>
          <View style={styles.elementsContainer}>
            {elements.map((element, index) => (
              <View key={`${element}-${index}`} style={styles.elementItem}>
                <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
                <Text style={styles.elementText}>
                  {element.charAt(0).toUpperCase() + element.slice(1)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
      
      {/* Trend Matches */}
      {trendsData.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Trend Matches</Text>
          <FlatList
            data={trendsData}
            keyExtractor={(item, index) => `trend-${index}`}
            renderItem={({ item }) => (
              <View style={styles.trendItem}>
                <View style={styles.trendHeader}>
                  <Text style={styles.trendName}>{item.name}</Text>
                  <Text style={styles.trendMatch}>
                    {Math.round(item.match * 100)}% match
                  </Text>
                </View>
                
                {item.seasonality && (
                  <View style={styles.trendSeasonality}>
                    <Text style={styles.seasonalityText}>
                      {item.seasonality === 'current' 
                        ? 'Current Season' 
                        : item.seasonality === 'upcoming' 
                          ? 'Upcoming Trend' 
                          : 'Classic Style'}
                    </Text>
                  </View>
                )}
              </View>
            )}
            scrollEnabled={false}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: colors.white,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  title: {
    ...typography.h2,
    color: colors.text,
    marginBottom: 16,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text,
    marginBottom: 12,
  },
  categoryContainer: {
    backgroundColor: colors.lightGray,
    borderRadius: 8,
    padding: 12,
  },
  categoryText: {
    ...typography.body,
    fontWeight: '600',
    color: colors.text,
  },
  matchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  matchBarContainer: {
    flex: 1,
    height: 12,
    backgroundColor: colors.lightGray,
    borderRadius: 6,
    overflow: 'hidden',
    marginRight: 12,
  },
  matchBar: {
    height: '100%',
    borderRadius: 6,
  },
  matchPercentage: {
    ...typography.body,
    fontWeight: '600',
    width: 50,
    textAlign: 'right',
  },
  matchQuality: {
    ...typography.caption,
    fontWeight: '500',
  },
  elementsContainer: {
    marginTop: 4,
  },
  elementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  elementText: {
    ...typography.body,
    marginLeft: 8,
    color: colors.text,
  },
  trendItem: {
    backgroundColor: colors.lightGray,
    borderRadius: 8,
    padding: 12,
  },
  trendHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  trendName: {
    ...typography.h4,
    color: colors.text,
  },
  trendMatch: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '600',
  },
  trendSeasonality: {
    backgroundColor: colors.primary + '20', // 20% opacity
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  seasonalityText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '500',
  },
  separator: {
    height: 12,
  },
});

export default StyleMatch;