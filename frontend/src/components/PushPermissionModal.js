import React from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LIGHT_THEME, COLORS } from '../constants/colors';

const PushPermissionModal = ({ visible, onEnable, onDismiss }) => (
  <Modal
    visible={visible}
    transparent
    animationType="slide"
    onRequestClose={onDismiss}
  >
    <View style={styles.overlay}>
      <View style={styles.sheet}>
        {/* Icon */}
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons name="bell-ring-outline" size={32} color={LIGHT_THEME.accent} />
        </View>

        {/* Content */}
        <Text style={styles.title}>Get style tips & reminders</Text>
        <Text style={styles.body}>
          We'll notify you about daily style tips and remind you to log your outfits. We'll only notify you when it matters.
        </Text>

        {/* Buttons */}
        <TouchableOpacity style={styles.enableBtn} onPress={onEnable} activeOpacity={0.85}>
          <Text style={styles.enableText}>Enable Notifications</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss} activeOpacity={0.7}>
          <Text style={styles.dismissText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 28,
    paddingTop: 28,
    paddingBottom: 40,
    alignItems: 'center',
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: LIGHT_THEME.accent + '18',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: LIGHT_THEME.deep,
    textAlign: 'center',
    marginBottom: 10,
  },
  body: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
    lineHeight: 21,
    marginBottom: 28,
  },
  enableBtn: {
    backgroundColor: LIGHT_THEME.accent,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 32,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  enableText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  dismissBtn: {
    paddingVertical: 10,
  },
  dismissText: {
    color: COLORS.muted,
    fontSize: 14,
    fontWeight: '500',
  },
});

export default PushPermissionModal;
