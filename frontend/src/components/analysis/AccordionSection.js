import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Editorial section that always shows its label, title and optional preview,
 * and reveals the detail (children) only when the header is tapped.
 */
const AccordionSection = ({ label, title, preview, children, defaultOpen = false, titleStyle }) => {
  const [open, setOpen] = useState(defaultOpen);
  const hasDetail = React.Children.toArray(children).length > 0;

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(prev => !prev);
  };

  return (
    <View style={styles.container}>
      <TouchableOpacity
        onPress={toggle}
        disabled={!hasDetail}
        activeOpacity={0.7}
        accessibilityRole={hasDetail ? 'button' : undefined}
        accessibilityState={hasDetail ? { expanded: open } : undefined}
        accessibilityHint={hasDetail ? (open ? 'Hides the details' : 'Shows the details') : undefined}
      >
        <View style={styles.head}>
          <Text style={styles.headLabel}>{label}</Text>
          <View style={styles.headRule} />
        </View>
        <View style={styles.titleRow}>
          {title ? (
            <Text style={[styles.title, titleStyle]} numberOfLines={2}>{title}</Text>
          ) : <View style={{ flex: 1 }} />}
          {hasDetail && (
            <View style={styles.toggle}>
              <Text style={styles.toggleText}>{open ? 'Less' : 'Details'}</Text>
              <MaterialCommunityIcons
                name={open ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={COLORS.primary}
              />
            </View>
          )}
        </View>
      </TouchableOpacity>

      {preview}

      {open && hasDetail && <View style={styles.body}>{children}</View>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { marginHorizontal: 16, marginTop: 8, marginBottom: 20 },
  head:      { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10 },
  headLabel: { fontSize: 9, fontWeight: '800', letterSpacing: 2, color: COLORS.muted },
  headRule:  { flex: 1, height: 1, backgroundColor: COLORS.border || '#F0E8F0' },
  titleRow:  { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title:     { flex: 1, fontSize: 26, fontWeight: '800', color: COLORS.text?.primary || '#1C1428',
               letterSpacing: -0.8, lineHeight: 30, textTransform: 'capitalize' },
  toggle:    { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6, paddingLeft: 8 },
  toggleText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3, color: COLORS.primary },
  body:      { marginTop: 18 },
});

export default AccordionSection;
