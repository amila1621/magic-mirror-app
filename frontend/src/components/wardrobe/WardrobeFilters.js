import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { CloseIcon } from '../../utils/MaterialIcons';

const WardrobeFilters = ({ filters, onFiltersChange, onClose }) => {
  const [localFilters, setLocalFilters] = useState(filters);

  const filterOptions = {
    category: [
      'tops', 'bottoms', 'outerwear', 'dresses', 'shoes', 'accessories', 'underwear'
    ],
    type: [
      'shirt', 'blouse', 't-shirt', 'sweater', 'hoodie', 'jacket', 'coat',
      'jeans', 'pants', 'shorts', 'skirt', 'dress', 'shoes', 'sneakers'
    ],
    color: [
      'black', 'white', 'gray', 'navy', 'blue', 'red', 'pink', 'green',
      'yellow', 'orange', 'purple', 'brown', 'beige'
    ],
    style: [
      'casual', 'formal', 'business', 'sporty', 'elegant', 'trendy',
      'classic', 'vintage', 'bohemian', 'minimalist'
    ],
    occasion: [
      'work', 'casual', 'formal', 'party', 'date', 'sports', 'travel',
      'business meetings', 'interviews', 'wedding'
    ]
  };

  const toggleFilter = (filterType, value) => {
    setLocalFilters(prev => ({
      ...prev,
      [filterType]: prev[filterType] === value ? undefined : value
    }));
  };

  const toggleFavorites = () => {
    setLocalFilters(prev => ({
      ...prev,
      favorites: !prev.favorites
    }));
  };

  const applyFilters = () => {
    // Remove undefined values
    const cleanFilters = Object.fromEntries(
      Object.entries(localFilters).filter(([_, value]) => value !== undefined)
    );
    onFiltersChange(cleanFilters);
    onClose();
  };

  const clearAllFilters = () => {
    setLocalFilters({});
    onFiltersChange({});
    onClose();
  };

  const renderFilterSection = (title, filterType, options) => (
    <View style={styles.filterSection}>
      <Text style={styles.filterTitle}>{title}</Text>
      <View style={styles.filterOptions}>
        {options.map((option) => (
          <TouchableOpacity
            key={option}
            style={[
              styles.filterOption,
              localFilters[filterType] === option && styles.filterOptionActive
            ]}
            onPress={() => toggleFilter(filterType, option)}
          >
            <Text
              style={[
                styles.filterOptionText,
                localFilters[filterType] === option && styles.filterOptionTextActive
              ]}
            >
              {option.charAt(0).toUpperCase() + option.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Filter Wardrobe</Text>
        <TouchableOpacity style={styles.closeButton} onPress={onClose}>
          <CloseIcon size={24} color={COLORS.text.secondary} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Favorites Toggle */}
        <View style={styles.filterSection}>
          <TouchableOpacity
            style={[
              styles.favoritesToggle,
              localFilters.favorites && styles.favoritesToggleActive
            ]}
            onPress={toggleFavorites}
          >
            <Text
              style={[
                styles.favoritesToggleText,
                localFilters.favorites && styles.favoritesToggleTextActive
              ]}
            >
              ❤️ Favorites Only
            </Text>
          </TouchableOpacity>
        </View>

        {/* Filter Sections */}
        {renderFilterSection('Category', 'category', filterOptions.category)}
        {renderFilterSection('Item Type', 'type', filterOptions.type)}
        {renderFilterSection('Color', 'color', filterOptions.color)}
        {renderFilterSection('Style', 'style', filterOptions.style)}
        {renderFilterSection('Occasion', 'occasion', filterOptions.occasion)}
      </ScrollView>

      {/* Footer */}
      <View style={styles.footer}>
        <TouchableOpacity style={styles.clearButton} onPress={clearAllFilters}>
          <Text style={styles.clearButtonText}>Clear All</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.applyButton} onPress={applyFilters}>
          <Text style={styles.applyButtonText}>Apply Filters</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.white,
    marginHorizontal: 16,
    marginVertical: 8,
    borderRadius: 12,
    maxHeight: '70%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  closeButton: {
    padding: 4,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  filterSection: {
    marginBottom: 24,
  },
  filterTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 12,
  },
  filterOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterOption: {
    backgroundColor: COLORS.background,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  filterOptionActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterOptionText: {
    fontSize: 14,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  filterOptionTextActive: {
    color: COLORS.white,
  },
  favoritesToggle: {
    backgroundColor: COLORS.background,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
    alignSelf: 'flex-start',
  },
  favoritesToggleActive: {
    backgroundColor: COLORS.error.background,
    borderColor: COLORS.error.text,
  },
  favoritesToggleText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    fontWeight: '500',
  },
  favoritesToggleTextActive: {
    color: COLORS.error.text,
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
  },
  clearButton: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  clearButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.secondary,
  },
  applyButton: {
    flex: 2,
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  applyButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
});

export default WardrobeFilters;