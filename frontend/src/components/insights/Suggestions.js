// src/components/insights/Suggestions.js
import React from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';

const Suggestions = ({ suggestions = [], onSuggestionPress }) => {
  if (!suggestions || suggestions.length === 0) return null;
  
  // Group suggestions by type for better organization
  const groupedSuggestions = suggestions.reduce((groups, suggestion) => {
    const type = suggestion.type || 'general';
    if (!groups[type]) {
      groups[type] = [];
    }
    groups[type].push(suggestion);
    return groups;
  }, {});
  
  // Format the type name for display
  const formatType = (type) => {
    return type
      .split(/[_-]/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };
  
  // Get icon name based on suggestion type
  const getSuggestionIcon = (type) => {
    switch (type.toLowerCase()) {
      case 'improvement':
        return 'construct-outline';
      case 'complement':
        return 'add-circle-outline';
      case 'alternative':
        return 'sync-outline';
      case 'accessory':
        return 'diamond-outline';
      case 'color':
        return 'color-palette-outline';
      case 'style':
        return 'shirt-outline';
      default:
        return 'bulb-outline';
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Personalized Suggestions</Text>
      
      {Object.entries(groupedSuggestions).map(([type, items]) => (
        <View key={type} style={styles.section}>
          <Text style={styles.sectionTitle}>{formatType(type)} Suggestions</Text>
          
          <FlatList
            data={items}
            keyExtractor={(item, index) => `suggestion-${type}-${index}`}
            renderItem={({ item }) => (
              <TouchableOpacity 
                style={styles.suggestionItem}
                onPress={() => onSuggestionPress && onSuggestionPress(item)}
                activeOpacity={onSuggestionPress ? 0.7 : 1}
              >
                <View style={styles.suggestionIconContainer}>
                  <Ionicons 
                    name={getSuggestionIcon(type)} 
                    size={24} 
                    color={colors.primary} 
                  />
                </View>
                <View style={styles.suggestionContent}>
                  <Text style={styles.suggestionText}>{item.text}</Text>
                  
                  {item.subtext && (
                    <Text style={styles.suggestionSubtext}>{item.subtext}</Text>
                  )}
                </View>
                
                {onSuggestionPress && (
                  <Ionicons 
                    name="chevron-forward" 
                    size={20} 
                    color={colors.lightText} 
                    style={styles.chevron}
                  />
                )}
              </TouchableOpacity>
            )}
            scrollEnabled={false}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>
      ))}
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
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  suggestionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  suggestionContent: {
    flex: 1,
  },
  suggestionText: {
    ...typography.body,
    color: colors.text,
  },
  suggestionSubtext: {
    ...typography.caption,
    color: colors.lightText,
    marginTop: 4,
  },
  chevron: {
    marginLeft: 8,
  },
  separator: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: 52, // Align with the content, not the icon
  },
});

export default Suggestions; 