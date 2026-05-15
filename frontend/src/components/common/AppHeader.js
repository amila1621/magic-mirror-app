import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/MaterialIcons';

const AppHeader = ({
  title,
  onBackPress,
  showBackButton = true,
  rightComponent = null,
  backgroundColor = COLORS.background,    // Warm ivory default
  titleColor = COLORS.deep,              // Plum default
  backButtonColor = COLORS.deep,         // Plum default
  style,
  safeAreaStyle,
}) => {
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor }, safeAreaStyle]}>
      <View style={[styles.header, { backgroundColor }, style]}>
        <View style={styles.leftSection}>
          {showBackButton ? (
            <TouchableOpacity
              style={styles.backButton}
              onPress={onBackPress}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <BackIcon size={24} color={backButtonColor} />
            </TouchableOpacity>
          ) : (
            <View style={styles.backButton} />
          )}
        </View>

        <View style={styles.centerSection}>
          <Text style={[styles.headerTitle, { color: titleColor }]}>{title}</Text>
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
    backgroundColor: COLORS.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,  // Subtle mauve-tinted separator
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
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: -0.2,
    color: COLORS.deep,
  },
  rightPlaceholder: {
    width: 40,
    height: 40,
  },
});

export default AppHeader;
