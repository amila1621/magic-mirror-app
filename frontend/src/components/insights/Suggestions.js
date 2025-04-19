// Suggestions component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  FlatList,
  TouchableOpacity 
} from 'react-native';
import { NEUTRAL, PRIMARY, SEMANTIC } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import Card from '../common/Card';

/**
 * Component for displaying outfit suggestions and recommendations
 * 
 * @param {object} props - Component props
 * @param {Array} props.suggestions - Array of suggestion items
 * @param {boolean} props.isPremium - Whether user has premium access
 * @param {function} props.onSuggestionPress - Function called when a suggestion is pressed
 * @param {object} props.style - Additional styles
 */
const Suggestions = ({
  suggestions = [],
  isPremium = false,
  onSuggestionPress,
  style
}) => {
  // If no suggestions or empty array, show placeholder
  if (!suggestions || suggestions.length === 0) {
    return (
      <Card 
        title="Suggestions" 
        style={[styles.container, style]}
      >
        <Text style={styles.placeholderText}>
          No suggestions available
        </Text>
      </Card>
    );
  }
  
  // Get icon for suggestion type
  const getSuggestionIcon = (type) => {
    switch (type) {
      case 'improvement':
        return '⚠️';
      case 'complement':
        return '👍';
      case 'shopping':
        return '🛍️';
      case 'alternative':
        return '🔄';
      default:
        return '💡';
    }
  };
  
  // Get suggestion style based on type
  const getSuggestionStyle = (type) => {
    switch (type) {
      case 'improvement':
        return styles.improvementSuggestion;
      case 'complement':
        return styles.complementSuggestion;
      case 'shopping':
        return styles.shoppingSuggestion;
      case 'alternative':
        return styles.alternativeSuggestion;
      default:
        return null;
    }
  };
  
  // Filter suggestions based on premium status
  const filteredSuggestions = suggestions.filter(item => {
    // If user is premium, show all suggestions
    if (isPremium) return true;
    
    // For free users, hide shopping and some alternative suggestions
    if (item.premiumOnly) return false;
    if (item.type === 'shopping') return false;
    
    // Limit number of suggestions for free users
    return true;
  });
  
  // Render a suggestion item
  const renderSuggestionItem = ({ item, index }) => {
    return (
      <TouchableOpacity
        style={[
          styles.suggestionItem,
          getSuggestionStyle(item.type)
        ]}
        onPress={() => onSuggestionPress && onSuggestionPress(item)}
        disabled={!item.actionable}
      >
        <View style={styles.suggestionIconContainer}>
          <Text style={styles.suggestionIcon}>
            {getSuggestionIcon(item.type)}
          </Text>
        </View>
        <View style={styles.suggestionContent}>
          <Text style={styles.suggestionText}>
            {item.text}
          </Text>
          {item.subtext && (
            <Text style={styles.suggestionSubtext}>
              {item.subtext}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };
  
  return (
    <Card 
      title="Suggestions & Tips" 
      style={[styles.container, style]}
    >
      <FlatList
        data={filteredSuggestions}
        renderItem={renderSuggestionItem}
        keyExtractor={(item, index) => `suggestion-${index}`}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.suggestionsList}
      />
      
      {/* Premium upsell */}
      {!isPremium && filteredSuggestions.length < suggestions.length && (
        <View style={styles.premiumUpsell}>
          <Text style={styles.premiumText}>
            Upgrade to Premium for {suggestions.length - filteredSuggestions.length} more personalized suggestions
          </Text>
        </View>
      )}
    </Card>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  placeholderText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARK,
    textAlign: 'center',
    padding: 16,
  },
  suggestionsList: {
    paddingVertical: 8,
  },
  suggestionItem: {
    flexDirection: 'row',
    padding: 12,
    borderRadius: 8,
    backgroundColor: NEUTRAL.LIGHTER,
  },
  improvementSuggestion: {
    backgroundColor: withOpacity(SEMANTIC.WARNING, 0.1),
  },
  complementSuggestion: {
    backgroundColor: withOpacity(SEMANTIC.SUCCESS, 0.1),
  },
  shoppingSuggestion: {
    backgroundColor: withOpacity(PRIMARY.LIGHT, 0.2),
  },
  alternativeSuggestion: {
    backgroundColor: withOpacity(SEMANTIC.INFO, 0.1),
  },
  suggestionIconContainer: {
    marginRight: 12,
    alignSelf: 'flex-start',
  },
  suggestionIcon: {
    fontSize: 18,
  },
  suggestionContent: {
    flex: 1,
  },
  suggestionText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKEST,
  },
  suggestionSubtext: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
    marginTop: 4,
  },
  separator: {
    height: 8,
  },
  premiumUpsell: {
    borderTopWidth: 1,
    borderTopColor: NEUTRAL.LIGHTER,
    paddingTop: 12,
    marginTop: 8,
  },
  premiumText: {
    ...TEXT_STYLE.CAPTION,
    color: PRIMARY.MAIN,
    textAlign: 'center',
    fontStyle: 'italic',
  },
});

export default Suggestions;