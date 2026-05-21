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
import { COLORS } from '../../constants/colors';
import { CloseIcon } from '../../utils/MaterialIcons';

const FORMALITY_OPTIONS = ['casual', 'smart casual', 'business', 'formal'];
const SEASON_OPTIONS = ['spring', 'summer', 'autumn', 'winter'];

const WardrobeFilters = ({ filters, onFiltersChange, onClose, stats }) => {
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
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.pills}>
        {options.map(opt => {
          const active = localFilters[filterType] === opt;
          return (
            <TouchableOpacity
              key={opt}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => toggleFilter(filterType, opt)}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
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

      <View style={styles.sheet}>
        {/* Handle bar */}
        <View style={styles.handle} />

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Filter Wardrobe</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <CloseIcon size={22} color={COLORS.text.secondary} />
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
          {renderSection('Category', 'category', categoryOptions)}
          {colorOptions.length > 0 && renderSection('Color', 'color', colorOptions)}
          {renderSection('Formality', 'formality_level', FORMALITY_OPTIONS)}
          {renderSection('Season', 'season', SEASON_OPTIONS)}
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <TouchableOpacity style={styles.clearBtn2} onPress={clearAllFilters}>
            <Text style={styles.clearBtnText}>Clear All</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.applyBtn} onPress={applyFilters}>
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
    backgroundColor: '#FFFFFF',
    maxHeight: '75%',
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E0E0E0',
  },
  handle: {
    width: 32,
    height: 2,
    backgroundColor: '#E0E0E0',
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
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  headerTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    color: COLORS.text?.primary || '#333333',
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
    fontSize: 9,
    fontWeight: '800',
    color: COLORS.text?.secondary || '#757575',
    textTransform: 'uppercase',
    letterSpacing: 2,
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E0E0E0',
    backgroundColor: '#FAFAFA',
  },
  pillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  pillText: {
    fontSize: 13,
    color: COLORS.text?.secondary || '#757575',
    fontWeight: '500',
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  footer: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F0F0F0',
  },
  clearBtn2: {
    flex: 1,
    paddingVertical: 13,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E0E0E0',
  },
  clearBtnText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: COLORS.text?.secondary || '#757575',
  },
  applyBtn: {
    flex: 2,
    backgroundColor: COLORS.primary,
    paddingVertical: 13,
    alignItems: 'center',
  },
  applyBtnText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },
});
