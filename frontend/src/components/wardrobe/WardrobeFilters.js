import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import { CloseIcon } from '../../utils/MaterialIcons';
import { useTheme } from '../../utils/ThemeContext';

const FORMALITY_OPTIONS = ['casual', 'smart casual', 'business', 'formal'];
const SEASON_OPTIONS = ['spring', 'summer', 'autumn', 'winter'];

const WardrobeFilters = ({ filters, onFiltersChange, onClose, stats }) => {
  const { theme } = useTheme();
  const [localFilters, setLocalFilters] = useState(filters);

  // Derive categories and colors from actual wardrobe stats
  const categoryOptions = stats?.items_by_category
    ? Object.keys(stats.items_by_category).sort()
    : ['tops', 'bottoms', 'outerwear', 'dresses', 'footwear', 'accessories'];

  const colorOptions = stats?.items_by_color
    ? Object.keys(stats.items_by_color).sort()
    : [];

  const toggleFilter = (filterType, value) => {
    setLocalFilters(prev => ({
      ...prev,
      [filterType]: prev[filterType] === value ? undefined : value,
    }));
  };

  const applyFilters = () => {
    const cleanFilters = Object.fromEntries(
      Object.entries(localFilters).filter(([_, v]) => v !== undefined)
    );
    onFiltersChange(cleanFilters);
    onClose();
  };

  const clearAllFilters = () => {
    setLocalFilters({});
    onFiltersChange({});
    onClose();
  };

  const activeCount = Object.values(localFilters).filter(Boolean).length;

  const renderSection = (title, filterType, options) => (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: theme.text.secondary }]}>{title}</Text>
      <View style={styles.pills}>
        {options.map(opt => {
          const active = localFilters[filterType] === opt;
          return (
            <TouchableOpacity
              key={opt}
              style={[
                styles.pill,
                { backgroundColor: theme.background, borderColor: theme.border },
                active && { backgroundColor: theme.primary, borderColor: theme.primary },
              ]}
              onPress={() => toggleFilter(filterType, opt)}
            >
              <Text style={[
                styles.pillText,
                { color: theme.text.secondary },
                active && { color: theme.text.inverse, fontWeight: '600' },
              ]}>
                {opt.charAt(0).toUpperCase() + opt.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.backdrop} />
      </TouchableWithoutFeedback>

      <View style={[styles.sheet, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        {/* Handle bar */}
        <View style={[styles.handle, { backgroundColor: theme.border }]} />

        {/* Header */}
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Text style={[styles.headerTitle, { color: theme.text.primary }]}>Filter Wardrobe</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <CloseIcon size={22} color={theme.text.secondary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {renderSection('Category', 'category', categoryOptions)}
          {colorOptions.length > 0 && renderSection('Color', 'color', colorOptions)}
          {renderSection('Formality', 'formality_level', FORMALITY_OPTIONS)}
          {renderSection('Season', 'season', SEASON_OPTIONS)}
        </ScrollView>

        {/* Footer */}
        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <TouchableOpacity style={[styles.clearBtn2, { borderColor: theme.border }]} onPress={clearAllFilters}>
            <Text style={[styles.clearBtnText, { color: theme.text.secondary }]}>Clear All</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.applyBtn, { backgroundColor: theme.primary }]} onPress={applyFilters}>
            <Text style={styles.applyBtnText}>
              Apply{activeCount > 0 ? ` (${activeCount})` : ''}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

export default WardrobeFilters;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  sheet: {
    maxHeight: '75%',
    paddingBottom: 24,
    borderTopWidth: 1,
  },
  handle: {
    width: 32,
    height: 2,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  section: {
    marginTop: 18,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: 10,
  },
  pills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderRadius: 8,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '500',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 1,
  },
  clearBtn2: {
    flex: 1,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  applyBtn: {
    flex: 2,
    paddingVertical: 13,
    alignItems: 'center',
    borderRadius: 8,
  },
  applyBtnText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },
});
