import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  FlatList,
  StyleSheet,
  Platform,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import useAuthStore from '../store/zustand/authStore';
import { COLORS } from '../constants/colors';

const LANGUAGES = [
  { code: 'en',   label: 'English',   native: 'English',   active: true  },
  { code: 'zh',   label: '中文',       native: '中文',       active: true  },
  { code: 'fi',   label: 'Suomi',     native: 'Suomi',     active: true  },
  { code: 'fr',   label: 'Français',  native: 'Français',  active: true  },
  { code: 'es',   label: 'Español',   native: 'Español',   active: true  },
  { code: 'ja',   label: '日本語',     native: '日本語',     active: true  },
  { code: 'ko',   label: '한국어',     native: '한국어',     active: true  },
  { code: 'si',   label: 'සිංහල',     native: 'සිංහල',     active: true },
  
];

export default function LanguagePicker() {
  const { t, i18n } = useTranslation();
  const setLanguage = useAuthStore(state => state.setLanguage);
  const [open, setOpen] = useState(false);

  const currentLang = LANGUAGES.find(l => l.code === i18n.language) || LANGUAGES[0];

  const handleSelect = (lang) => {
    if (!lang.active) return;
    setLanguage(lang.code);
    setOpen(false);
  };

  return (
    <View style={styles.wrapper}>
      {/* Trigger row */}
      <TouchableOpacity
        style={styles.trigger}
        onPress={() => setOpen(true)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Language: ${currentLang.label}`}
      >
       
        <View style={styles.triggerRight}>
          <Text style={styles.triggerValue}>{currentLang.native}</Text>
          <Text style={styles.chevron}>›</Text>
        </View>
      </TouchableOpacity>

      {/* Dropdown modal */}
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={() => setOpen(false)}
        />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{t('languagePicker.title')}</Text>
            <TouchableOpacity onPress={() => setOpen(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Text style={styles.sheetClose}>✕</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={LANGUAGES}
            keyExtractor={item => item.code}
            renderItem={({ item }) => {
              const isSelected = i18n.language === item.code;
              return (
                <TouchableOpacity
                  style={[
                    styles.option,
                    isSelected && styles.optionSelected,
                    !item.active && styles.optionDisabled,
                  ]}
                  onPress={() => handleSelect(item)}
                  activeOpacity={item.active ? 0.6 : 1}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected, disabled: !item.active }}
                >
                  <View style={styles.optionLeft}>
                    <Text style={[
                      styles.optionLabel,
                      isSelected && styles.optionLabelSelected,
                      !item.active && styles.optionLabelDisabled,
                    ]}>
                      {item.native}
                    </Text>
                    {!item.active && (
                      <View style={styles.comingSoonBadge}>
                        <Text style={styles.comingSoonText}>Coming soon</Text>
                      </View>
                    )}
                  </View>
                  {isSelected && (
                    <Text style={styles.checkmark}>✓</Text>
                  )}
                </TouchableOpacity>
              );
            }}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 4,
  },

  /* Trigger */
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  triggerLabel: {
    fontSize: 16,
    color: COLORS.text?.primary || '#333',
  },
  triggerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  triggerValue: {
    fontSize: 16,
    color: COLORS.text?.secondary || '#888',
  },
  chevron: {
    fontSize: 20,
    color: COLORS.text?.secondary || '#888',
    marginTop: -1,
  },

  /* Backdrop */
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },

  /* Bottom sheet */
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    maxHeight: '60%',
    ...Platform.select({
      android: { elevation: 24 },
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.12,
        shadowRadius: 12,
      },
    }),
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e5e5',
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#111',
  },
  sheetClose: {
    fontSize: 16,
    color: '#888',
  },

  /* Options */
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  optionSelected: {
    backgroundColor: '#fafafa',
  },
  optionDisabled: {
    opacity: 0.45,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionLabel: {
    fontSize: 16,
    color: '#222',
  },
  optionLabelSelected: {
    fontWeight: '600',
    color: COLORS.primary || '#FF8370',
  },
  optionLabelDisabled: {
    color: '#aaa',
  },
  comingSoonBadge: {
    backgroundColor: '#f0f0f0',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  comingSoonText: {
    fontSize: 11,
    color: '#888',
    fontWeight: '500',
  },
  checkmark: {
    fontSize: 16,
    color: COLORS.primary || '#FF8370',
    fontWeight: '600',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#f0f0f0',
    marginHorizontal: 20,
  },
});
