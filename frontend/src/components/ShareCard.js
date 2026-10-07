import React, { forwardRef } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { COLORS } from '../constants/colors';
import { getCurrentBaseUrl } from '../api/apiClient';

const ShareCard = forwardRef(({ outfit, caption }, ref) => {
  const raw =
    outfit?.thumbnail_url ||
    outfit?.local_photo_reference ||
    outfit?.image_url ||
    outfit?.image_path ||
    outfit?.image ||
    outfit?.imageUrl;

  const imageUri = (() => {
    if (!raw) return null;
    if (raw.startsWith('http') || raw.startsWith('file://') || raw.startsWith('data:')) return raw;
    return `${getCurrentBaseUrl().replace('/api/v1', '')}${raw}`;
  })();

  return (
    <View ref={ref} style={styles.card}>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={styles.photo}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.photo, styles.photoPlaceholder]} />
      )}

      {/* Branding overlay at bottom */}
      <View style={styles.brand}>
        <Image
          source={require('../assets/images/icon.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <Text style={styles.brandName}>Magic Mirror</Text>
      </View>
      {caption ? (
        <View style={styles.captionBlock}>
          <Text style={styles.captionText} numberOfLines={6}>{caption}</Text>
        </View>
      ) : null}
    </View>
  );
});

const CARD_WIDTH = 320;

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    backgroundColor: COLORS.white,
    overflow: 'hidden',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  photo: {
    width: CARD_WIDTH,
    height: CARD_WIDTH * 1.25,
    backgroundColor: COLORS.lightGray,
  },
  photoPlaceholder: {
    backgroundColor: COLORS.lightGray,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: COLORS.white,
  },
  logo: {
    width: 22,
    height: 22,
    marginRight: 6,
  },
  brandName: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  captionBlock: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 14,
    backgroundColor: COLORS.white,
  },
  captionText: {
    fontSize: 11,
    color: COLORS.text?.secondary || '#757575',
    lineHeight: 16,
    fontStyle: 'italic',
  },
});

export default ShareCard;
