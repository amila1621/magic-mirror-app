import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon } from '../../utils/MaterialIcons';

const AppHeader = ({
  title,
  onBackPress,
  showBackButton = true,
  rightComponent = null,
  backgroundColor = COLORS.primary,
  titleColor = COLORS.white,
  backButtonColor = COLORS.white,
  style,
  safeAreaStyle,
}) => {
return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor }, safeAreaStyle]}>
        <View style={[styles.header, { backgroundColor, marginTop: 75 }, style]}>
            <View style={styles.leftSection}>
                {showBackButton ? (
                    <TouchableOpacity 
                        style={styles.backButton}
                        onPress={onBackPress}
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
    backgroundColor: COLORS.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 20,
    minHeight: 60,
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
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  rightPlaceholder: {
    width: 40,
    height: 40,
  },
});

export default AppHeader;
