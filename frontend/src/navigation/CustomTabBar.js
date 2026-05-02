import React, { useRef } from 'react';
import { View, Text, TouchableOpacity, Animated, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../constants/colors';
import { HomeIcon, CameraIcon, InsightsIcon, ProfileIcon, WardrobeIcon } from '../utils/MaterialIcons';

const CAMERA_SIZE = 56;
export const TAB_BAR_HEIGHT = 68;

const TABS = [
  { name: 'Home',     label: 'Home',     Icon: HomeIcon },
  { name: 'Wardrobe', label: 'Wardrobe', Icon: WardrobeIcon },
  { name: 'Camera',   label: null,       Icon: CameraIcon,   isCenter: true },
  { name: 'Insights', label: 'Insights', Icon: InsightsIcon },
  { name: 'Profile',  label: 'Profile',  Icon: ProfileIcon },
];

export default function CustomTabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const scales = useRef(TABS.map(() => new Animated.Value(1))).current;

  const bounce = (index) => {
    Animated.sequence([
      Animated.timing(scales[index], { toValue: 0.85, duration: 80, useNativeDriver: true }),
      Animated.spring(scales[index], { toValue: 1, friction: 4, tension: 200, useNativeDriver: true }),
    ]).start();
  };

  const handlePress = (name, index) => {
    bounce(index);
    if (state.index !== index) navigation.navigate(name);
  };

  const cameraIdx = TABS.findIndex(t => t.isCenter);
  const isCameraFocused = state.index === cameraIdx;

  if (isCameraFocused) return null;

  return (
    <View style={[styles.wrapper, { paddingBottom: insets.bottom }]}>
      {/* Camera FAB — sits above the bar */}
      <View style={styles.fabAnchor} pointerEvents="box-none">
        <TouchableOpacity
          onPress={() => handlePress('Camera', cameraIdx)}
          activeOpacity={0.88}
        >
          <Animated.View style={[
            styles.cameraFab,
            isCameraFocused && styles.cameraFabFocused,
            { transform: [{ scale: scales[cameraIdx] }] },
          ]}>
            <CameraIcon size={26} color={COLORS.white} />
          </Animated.View>
        </TouchableOpacity>
      </View>

      {/* Tab bar */}
      <View style={styles.bar}>
        {state.routes.map((route, index) => {
          const tab = TABS.find(t => t.name === route.name);
          if (!tab) return null;

          if (tab.isCenter) {
            return <View key={route.key} style={styles.centerSlot} />;
          }

          const isFocused = state.index === index;
          const TabIcon = tab.Icon;

          return (
            <TouchableOpacity
              key={route.key}
              style={styles.tabItem}
              onPress={() => handlePress(route.name, index)}
              activeOpacity={0.85}
            >
              <Animated.View
                style={[styles.iconWrap, isFocused && styles.iconWrapActive, { transform: [{ scale: scales[index] }] }]}
              >
                <TabIcon size={22} color={isFocused ? COLORS.primary : '#BBBBBB'} />
              </Animated.View>
              <Text style={[styles.label, isFocused && styles.labelActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
  },
  fabAnchor: {
    position: 'absolute',
    top: -(CAMERA_SIZE / 2) + 32,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  cameraFab: {
    width: CAMERA_SIZE,
    height: CAMERA_SIZE,
    borderRadius: CAMERA_SIZE / 2,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: COLORS.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 12,
  },
  cameraFabFocused: {
    shadowOpacity: 0.65,
    shadowRadius: 18,
    elevation: 16,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: TAB_BAR_HEIGHT,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EFEFEF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 12,
    paddingHorizontal: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 4,
    gap: 4,
  },
  iconWrap: {
    width: 44,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: COLORS.primary + '1A',
  },
  label: {
    fontSize: 11,
    fontWeight: '500',
    color: '#BBBBBB',
    letterSpacing: 0.1,
  },
  labelActive: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  centerSlot: {
    flex: 1,
  },
});
