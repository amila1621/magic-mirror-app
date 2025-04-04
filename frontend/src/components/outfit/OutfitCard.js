// src/components/outfit/OutfitCard.js
import React from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  Image, 
  TouchableOpacity, 
  Dimensions 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { formatDate } from '../../utils/formatters';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.8;
const CARD_HEIGHT = CARD_WIDTH * 1.2; // 5:6 aspect ratio

const OutfitCard = ({ outfit, onPress }) => {
  if (!outfit) return null;
  
  const { 
    id, 
    imageUrl, 
    createdAt, 
    occasion, 
    insights 
  } = outfit;
  
  // Extract key insights for preview
  const styleCategory = insights?.style?.category || 'Unknown';
  const colorPalette = insights?.colors?.palette;
  const harmonyScore = insights?.colors?.harmony;
  const styleMatch = insights?.style?.match;
  
  // Format date
  const date = formatDate(createdAt);
  
  // Format the occasion name for display
  const formatOccasion = (occasion) => {
    return occasion?.charAt(0).toUpperCase() + occasion?.slice(1) || 'General';
  };
  
  // Format style category for display
  const formatStyleCategory = (category) => {
    return category
      .split(/[-_]/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <TouchableOpacity 
      style={styles.container}
      onPress={() => onPress && onPress(outfit)}
      activeOpacity={0.9}
    >
      {/* Image */}
      <Image 
        source={{ uri: imageUrl }} 
        style={styles.image}
        resizeMode="cover"
      />
      
      {/* Overlay with insights */}
      <View style={styles.overlay}>
        <View style={styles.header}>
          <View style={styles.dateContainer}>
            <Text style={styles.date}>{date}</Text>
          </View>
          
          <View style={styles.occasionContainer}>
            <Text style={styles.occasion}>{formatOccasion(occasion)}</Text>
          </View>
        </View>
        
        <View style={styles.contentContainer}>
          {/* Style category */}
          <View style={styles.insightItem}>
            <Ionicons name="shirt-outline" size={18} color={colors.white} />
            <Text style={styles.insightText}>
              {formatStyleCategory(styleCategory)}
            </Text>
          </View>
          
          {/* Color palette if available */}
          {colorPalette && (
            <View style={styles.insightItem}>
              <Ionicons name="color-palette-outline" size={18} color={colors.white} />
              <Text style={styles.insightText}>
                {colorPalette.charAt(0).toUpperCase() + colorPalette.slice(1)}
              </Text>
            </View>
          )}
          
          {/* Harmony score if available */}
          {harmonyScore !== undefined && (
            <View style={styles.insightItem}>
              <Ionicons name="sparkles-outline" size={18} color={colors.white} />
              <Text style={styles.insightText}>
                Harmony: {Math.round(harmonyScore * 100)}%
              </Text>
            </View>
          )}
          
          {/* Style match if available */}
          {styleMatch !== undefined && (
            <View style={styles.insightItem}>
              <Ionicons name="checkmark-circle-outline" size={18} color={colors.white} />
              <Text style={styles.insightText}>
                Match: {Math.round(styleMatch * 100)}%
              </Text>
            </View>
          )}
        </View>
        
        {/* View Details Button */}
        <View style={styles.viewDetailsContainer}>
          <Text style={styles.viewDetailsText}>View Details</Text>
          <Ionicons 
            name="chevron-forward" 
            size={16} 
            color={colors.white} 
          />
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    borderRadius: 16,
    overflow: 'hidden',
    marginHorizontal: 10,
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 5,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    justifyContent: 'space-between',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dateContainer: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  date: {
    ...typography.caption,
    color: colors.white,
  },
  occasionContainer: {
    backgroundColor: colors.primary + 'CC', // 80% opacity
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  occasion: {
    ...typography.caption,
    color: colors.white,
    fontWeight: '600',
  },
  contentContainer: {
    marginBottom: 16,
  },
  insightItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    marginBottom: 8,
  },
  insightText: {
    ...typography.caption,
    color: colors.white,
    marginLeft: 8,
    fontWeight: '500',
  },
  viewDetailsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  viewDetailsText: {
    ...typography.body,
    color: colors.white,
    fontWeight: '600',
    marginRight: 4,
  },
});

export default OutfitCard;