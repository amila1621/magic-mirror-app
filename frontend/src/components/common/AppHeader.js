import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../utils/ThemeContext';
import { BackIcon } from '../../utils/MaterialIcons';

const AppHeader = ({
  title,
  onBackPress,
  showBackButton = true,
  rightComponent = null,
  backgroundColor,
  titleColor,
  backButtonColor,
  style,
  safeAreaStyle,
}) => {
  const { theme, isDarkMode } = useTheme();

  const resolvedBg = backgroundColor ?? theme.surface;
  const resolvedTitleColor = titleColor ?? theme.text.primary;
  const resolvedBackColor = backButtonColor ?? theme.text.primary;

  const borderColor = isDarkMode
    ? 'rgba(255,255,255,0.08)'
    : 'rgba(0,0,0,0.06)';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: resolvedBg }, safeAreaStyle]}>
      <View
        style={[
          styles.header,
          { backgroundColor: resolvedBg, borderBottomColor: borderColor },
          style,
        ]}
      >
        <View style={styles.leftSection}>
          {showBackButton ? (
            <TouchableOpacity
              style={styles.backButton}
              onPress={onBackPress}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <BackIcon size={24} color={resolvedBackColor} />
            </TouchableOpacity>
          ) : (
            <View style={styles.backButton} />
          )}
        </View>

        <View style={styles.centerSection}>
          <Text style={[styles.headerTitle, { color: resolvedTitleColor }]}>
            {title}
          </Text>
        </View>

        <View style={styles.rightSection}>
          {rightComponent || <View style={styles.rightPlaceholder} />}
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    // background set inline
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth,
    // borderBottomColor set inline (theme-aware)
  },
  leftSection: {
    width: 60,
    alignItems: 'flex-start',
  },
  centerSection: {
    flex: 1,
    alignItems: 'center',
  },
  rightSection: {
    width: 60,
    alignItems: 'flex-end',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    // no borderRadius — square touch target
  },
  headerTitle: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
    textAlign: 'center',
    // color set inline
  },
  rightPlaceholder: {
    width: 40,
    height: 40,
  },
});

export default AppHeader;
