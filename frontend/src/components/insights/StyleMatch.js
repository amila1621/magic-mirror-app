// StyleMatch component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView 
} from 'react-native';
import { NEUTRAL, PRIMARY } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import Card from '../common/Card';
import { formatPercentage } from '../../utils/formatters';

/**
 * Component for displaying style match information for an outfit
 * 
 * @param {object} props - Component props
 * @param {object} props.styleData - Style analysis data
 * @param {boolean} props.isPremium - Whether user has premium access
 * @param {object} props.style - Additional styles
 */
const StyleMatch = ({
  styleData,
  isPremium = false,
  style
}) => {
  // If no style data, show placeholder
  if (!styleData) {
    return (
      <Card 
        title="Style Analysis" 
        style={[styles.container, style]}
      >
        <Text style={styles.placeholderText}>
          Style analysis not available
        </Text>
      </Card>
    );
  }
  
  const { 
    category, 
    match = 0, 
    elements = [], 
    alternativeStyles = [] 
  } = styleData;
  
  // Render match meter
  const renderMatchMeter = () => {
    const matchValue = Math.min(Math.max(match, 0), 1);
    
    return (
      <View style={styles.matchContainer}>
        <View style={styles.matchLabelContainer}>
          <Text style={styles.matchLabel}>Style Match</Text>
          <Text style={styles.matchValue}>
            {formatPercentage(matchValue, 0)}
          </Text>
        </View>
        
        <View style={styles.matchMeter}>
          <View 
            style={[
              styles.matchFill,
              { width: `${matchValue * 100}%` }
            ]} 
          />
        </View>
      </View>
    );
  };
  
  // Render style elements
  const renderElements = () => {
    if (!elements || elements.length === 0) {
      return null;
    }
    
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Key Elements</Text>
        <View style={styles.elementsContainer}>
          {elements.map((element, index) => (
            <View key={index} style={styles.elementItem}>
              <Text style={styles.elementText}>{element}</Text>
            </View>
          ))}
        </View>
      </View>
    );
  };
  
  // Render alternative styles (premium feature)
  const renderAlternativeStyles = () => {
    if (!isPremium || !alternativeStyles || alternativeStyles.length === 0) {
      return null;
    }
    
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Alternative Styles</Text>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.alternativesContainer}
        >
          {alternativeStyles.map((altStyle, index) => (
            <View key={index} style={styles.alternativeItem}>
              <Text style={styles.alternativeTitle}>{altStyle.name}</Text>
              <Text style={styles.alternativeMatch}>
                {formatPercentage(altStyle.match || 0, 0)} match
              </Text>
            </View>
          ))}
        </ScrollView>
      </View>
    );
  };
  
  return (
    <Card 
      title="Style Analysis" 
      style={[styles.container, style]}
    >
      {/* Style category */}
      <View style={styles.section}>
        <Text style={styles.categoryTitle}>{category}</Text>
        {renderMatchMeter()}
      </View>
      
      {/* Style elements */}
      {renderElements()}
      
      {/* Alternative styles (premium only) */}
      {renderAlternativeStyles()}
      
      {/* Premium upsell */}
      {!isPremium && (
        <View style={styles.premiumUpsell}>
          <Text style={styles.premiumText}>
            Upgrade to Premium for detailed style recommendations and alternatives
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
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    fontSize: 16,
    marginBottom: 8,
    color: NEUTRAL.DARKEST,
  },
  categoryTitle: {
    ...TEXT_STYLE.TITLE,
    fontSize: 20,
    color: NEUTRAL.DARKEST,
    marginBottom: 8,
    textTransform: 'capitalize',
  },
  matchContainer: {
    marginVertical: 8,
  },
  matchLabelContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  matchLabel: {
    ...TEXT_STYLE.BODY_BOLD,
    color: NEUTRAL.DARKER,
  },
  matchValue: {
    ...TEXT_STYLE.BODY,
    color: PRIMARY.MAIN,
    fontWeight: 'bold',
  },
  matchMeter: {
    height: 8,
    backgroundColor: NEUTRAL.LIGHTER,
    borderRadius: 4,
    overflow: 'hidden',
  },
  matchFill: {
    height: '100%',
    backgroundColor: PRIMARY.MAIN,
    borderRadius: 4,
  },
  elementsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  elementItem: {
    backgroundColor: NEUTRAL.LIGHTER,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  elementText: {
    ...TEXT_STYLE.BODY,
    fontSize: 14,
    color: NEUTRAL.DARKER,
  },
  alternativesContainer: {
    flexDirection: 'row',
    paddingVertical: 4,
  },
  alternativeItem: {
    backgroundColor: NEUTRAL.LIGHTER,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 12,
    minWidth: 120,
  },
  alternativeTitle: {
    ...TEXT_STYLE.BODY_BOLD,
    fontSize: 14,
    color: NEUTRAL.DARKEST,
    marginBottom: 4,
  },
  alternativeMatch: {
    ...TEXT_STYLE.CAPTION,
    color: PRIMARY.MAIN,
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

export default StyleMatch;