// OutfitCard component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  Image, 
  TouchableOpacity 
} from 'react-native';
import { NEUTRAL, PRIMARY, withOpacity } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import Card from '../common/Card';
import { formatRelativeTime, formatPercentage } from '../../utils/formatters';

// Error color for semantic UI
const SEMANTIC = {
  ERROR: '#D32F2F'
};

/**
 * Component for displaying an outfit card in the history list
 * 
 * @param {object} props - Component props
 * @param {object} props.outfit - Outfit data
 * @param {function} props.onPress - Function called when card is pressed
 * @param {function} props.onDelete - Function called when delete button is pressed
 * @param {boolean} props.compact - Whether to show a compact version
 * @param {object} props.style - Additional styles
 */
const OutfitCard = ({
  outfit,
  onPress,
  onDelete,
  compact = false,
  style,
}) => {
  if (!outfit) {
    return null;
  }
  
  // Extract outfit data with fallbacks for missing properties
  const { 
    id, 
    imageUrl, 
    createdAt, 
    occasion,
    style: outfitStyle = {},
    colors = {},
    insights = {}
  } = outfit;
  
  // Create subtitle from occasion and date
  const getSubtitle = () => {
    const parts = [];
    
    if (occasion) {
      parts.push(occasion);
    }
    
    if (createdAt) {
      const timeLabel = formatRelativeTime(createdAt);
      parts.push(timeLabel);
    }
    
    if (parts.length === 0) {
      return 'No additional details';
    }
    
    return parts.join(' • ');
  };
  
  // Create right content with style match
  const renderRightContent = () => {
    if (!outfitStyle || !outfitStyle.match) {
      return null;
    }
    
    return (
      <View style={styles.matchContainer}>
        <Text style={styles.matchValue}>
          {formatPercentage(outfitStyle.match, 0)}
        </Text>
        <Text style={styles.matchLabel}>Match</Text>
      </View>
    );
  };
  
  // Handle missing image URLs safely
  const safeImageUrl = imageUrl || 'https://via.placeholder.com/100x100?text=No+Image';
  
  // Compact version of the card for history lists
  if (compact) {
    return (
      <TouchableOpacity 
        onPress={() => onPress && onPress(outfit)}
        activeOpacity={0.7}
      >
        <View style={[styles.compactContainer, style]}>
          {/* Outfit image thumbnail */}
          <Image 
            source={{ uri: safeImageUrl }} 
            style={styles.compactImage}
            // Removed defaultSource that was causing the error
          />
          
          {/* Outfit info */}
          <View style={styles.compactContent}>
            <Text style={styles.compactTitle} numberOfLines={1}>
              {outfitStyle.category || 'Outfit'}
            </Text>
            <Text style={styles.compactSubtitle} numberOfLines={1}>
              {getSubtitle()}
            </Text>
          </View>
          
          {/* Match indicator */}
          {outfitStyle && outfitStyle.match && (
            <View style={styles.compactMatch}>
              <Text style={styles.compactMatchText}>
                {formatPercentage(outfitStyle.match, 0)}
              </Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  }
  
  // Regular card version with more details
  return (
    <Card
      title={outfitStyle.category || 'Outfit Analysis'}
      subtitle={getSubtitle()}
      image={safeImageUrl}
      onPress={() => onPress && onPress(outfit)}
      rightContent={renderRightContent()}
      style={[styles.container, style]}
    >
      <View style={styles.cardContent}>
        {/* Colors preview */}
        {colors && colors.primary && (
          <View style={styles.colorsPreview}>
            <View 
              style={[
                styles.colorSwatch,
                { backgroundColor: colors.primary }
              ]} 
            />
            {colors.secondary && Array.isArray(colors.secondary) && 
              colors.secondary.slice(0, 2).map((color, index) => (
                <View 
                  key={index}
                  style={[
                    styles.colorSwatch,
                    { backgroundColor: color }
                  ]} 
                />
              ))
            }
          </View>
        )}
        
        {/* Key insights */}
        {insights && insights.summary && (
          <Text style={styles.insightText} numberOfLines={2}>
            {insights.summary}
          </Text>
        )}
        
        {/* Delete button */}
        {onDelete && (
          <TouchableOpacity 
            style={styles.deleteButton}
            onPress={() => onDelete(outfit)}
            hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
          >
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        )}
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  cardContent: {
    minHeight: 40,
  },
  matchContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  matchValue: {
    ...TEXT_STYLE.SUBTITLE,
    color: PRIMARY.MAIN,
    fontSize: 16,
  },
  matchLabel: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    fontSize: 10,
  },
  colorsPreview: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  colorSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
    marginRight: 8,
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHT,
  },
  insightText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
  },
  deleteButton: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    padding: 4,
  },
  deleteText: {
    ...TEXT_STYLE.CAPTION,
    color: SEMANTIC.ERROR,
  },
  
  // Compact styles
  compactContainer: {
    flexDirection: 'row',
    backgroundColor: NEUTRAL.LIGHTEST,
    borderRadius: 8,
    overflow: 'hidden',
    marginVertical: 4,
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHTER,
  },
  compactImage: {
    width: 60,
    height: 60,
  },
  compactContent: {
    flex: 1,
    padding: 8,
    justifyContent: 'center',
  },
  compactTitle: {
    ...TEXT_STYLE.BODY_BOLD,
    color: NEUTRAL.DARKEST,
  },
  compactSubtitle: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    marginTop: 2,
  },
  compactMatch: {
    backgroundColor: withOpacity(PRIMARY.MAIN, 0.1),
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
    width: 50,
  },
  compactMatchText: {
    ...TEXT_STYLE.BODY_BOLD,
    color: PRIMARY.MAIN,
    fontSize: 14,
  },
});

export default OutfitCard;