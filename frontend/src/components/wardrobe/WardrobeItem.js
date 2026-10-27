import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Dimensions,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { HeartIcon, DeleteIcon } from '../../utils/MaterialIcons';
import useWardrobeImageStore from '../../store/zustand/wardrobeImageStore';
import { useTheme } from '../../utils/ThemeContext';

const { width } = Dimensions.get('window');
const GRID_CARD_WIDTH = (width - 32) / 3;

const ITEM_ICON_MAP = {
  shirt: 'tshirt-crew-outline',
  't-shirt': 'tshirt-crew-outline',
  tshirt: 'tshirt-crew-outline',
  blouse: 'tshirt-crew-outline',
  top: 'tshirt-crew-outline',
  tops: 'tshirt-crew-outline',
  sweater: 'tshirt-crew-outline',
  hoodie: 'tshirt-crew-outline',
  dress: 'hanger',
  skirt: 'hanger',
  pants: 'hanger',
  jeans: 'hanger',
  shorts: 'hanger',
  trousers: 'hanger',
  leggings: 'hanger',
  jacket: 'hanger',
  coat: 'hanger',
  blazer: 'hanger',
  cardigan: 'hanger',
  outerwear: 'hanger',
  shoes: 'shoe-heel',
  boots: 'shoe-heel',
  sneakers: 'shoe-heel',
  heels: 'shoe-heel',
  sandals: 'shoe-heel',
  footwear: 'shoe-heel',
  hat: 'hat-fedora',
  cap: 'hat-fedora',
  sunglasses: 'sunglasses',
  bag: 'bag-personal-outline',
  handbag: 'bag-personal-outline',
  accessories: 'necklace',
  jewelry: 'necklace',
  scarf: 'hanger',
  belt: 'hanger',
};

function getClothingIcon(itemType) {
  if (!itemType) return 'hanger';
  const key = itemType.toLowerCase().trim();
  return ITEM_ICON_MAP[key] || 'hanger';
}

function getCardColor(hex, name) {
  if (hex && hex !== '#000000' && hex !== '#ffffff' && hex !== '#FFFFFF') {
    return hex;
  }
  // Fallback palette for common color names
  const fallbacks = {
    black: '#2C2C2C',
    white: '#E8E8E8',
    navy: '#1B3A6B',
    blue: '#4A90D9',
    red: '#D94A4A',
    green: '#4A9D5E',
    yellow: '#E8C84A',
    orange: '#E87E4A',
    pink: '#E84A8F',
    purple: '#7B4AE8',
    brown: '#8B5E3C',
    gray: '#8C8C8C',
    grey: '#8C8C8C',
    beige: '#C9AA82',
    cream: '#E8DCC8',
    khaki: '#A89A6B',
  };
  const key = (name || '').toLowerCase().trim();
  return fallbacks[key] || '#9A7FBF';
}

function isDarkColor(hex) {
  if (!hex) return false;
  const h = hex.replace('#', '');
  const r = parseInt(h.substr(0, 2), 16);
  const g = parseInt(h.substr(2, 2), 16);
  const b = parseInt(h.substr(4, 2), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.55;
}

const WardrobeItem = ({ item, gridView, onToggleFavorite, onDelete, onTryOn }) => {
  const { theme } = useTheme();
  const localImage = useWardrobeImageStore(state => state.getImage(item.id));
  const cardColor = getCardColor(item.primary_color_hex, item.primary_color);
  const iconName = getClothingIcon(item.item_type);
  const dark = isDarkColor(cardColor);
  const iconColor = dark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.35)';
  const overlayColor = dark ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.25)';

  const handleDelete = () => {
    Alert.alert(
      'Remove Item',
      `Remove this ${item.item_type} from your wardrobe?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: onDelete },
      ]
    );
  };

  const formattedType = item.item_type
    ? item.item_type.charAt(0).toUpperCase() + item.item_type.slice(1)
    : 'Item';

  const formattedColor = item.primary_color
    ? item.primary_color.charAt(0).toUpperCase() + item.primary_color.slice(1)
    : '';

  if (gridView) {
    return (
      <View style={[styles.gridCard, { width: GRID_CARD_WIDTH, backgroundColor: theme.surface, borderColor: theme.border }]}>
        {/* Visual block — photo if available, else color swatch */}
        <View style={[styles.gridColorBlock, { backgroundColor: cardColor }]}>
          {localImage ? (
            <Image source={{ uri: localImage }} style={styles.gridImage} resizeMode="cover" />
          ) : (
            <>
              <View style={[styles.colorBlockOverlay, { backgroundColor: overlayColor }]} />
              <MaterialCommunityIcons name={iconName} size={38} color={iconColor} />
            </>
          )}
          {/* Actions overlaid on visual block */}
          <View style={styles.gridActions}>
            {onTryOn && localImage ? (
              <TouchableOpacity style={styles.iconBtn} onPress={() => onTryOn(localImage)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <MaterialCommunityIcons name="hanger" size={18} color="rgba(255,255,255,0.85)" />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.iconBtn} onPress={onToggleFavorite} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <HeartIcon
                size={18}
                color={item.is_favorite ? '#FF4D6D' : 'rgba(255,255,255,0.85)'}
                filled={item.is_favorite}
              />
            </TouchableOpacity>
            <TouchableOpacity style={styles.iconBtn} onPress={handleDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <DeleteIcon size={16} color="rgba(255,255,255,0.75)" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Details */}
        <View style={styles.gridDetails}>
          <Text style={[styles.itemType, { color: theme.text.primary }]}>{formattedType}</Text>
          <View style={styles.tagsRow}>
            {item.formality_level ? (
              <View style={[styles.tag, { backgroundColor: theme.primaryPale }]}>
                <Text style={[styles.tagText, { color: theme.primary }]}>{item.formality_level}</Text>
              </View>
            ) : null}
            {item.pattern && item.pattern !== 'solid' ? (
              <View style={[styles.tag, styles.tagAlt, { backgroundColor: theme.border }]}>
                <Text style={[styles.tagText, styles.tagTextAlt, { color: theme.text.secondary }]}>{item.pattern}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  // List view
  return (
    <View style={[styles.listCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.listColorBlock, { backgroundColor: cardColor }]}>
        {localImage ? (
          <Image source={{ uri: localImage }} style={styles.listImage} resizeMode="cover" />
        ) : (
          <>
            <View style={[styles.colorBlockOverlay, { backgroundColor: overlayColor }]} />
            <MaterialCommunityIcons name={iconName} size={36} color={iconColor} />
          </>
        )}
      </View>
      <View style={styles.listDetails}>
        <Text style={[styles.itemType, { color: theme.text.primary }]} numberOfLines={1}>{formattedType}</Text>
        <View style={styles.colorRow}>
          <View style={[styles.colorDot, { backgroundColor: cardColor }]} />
          <Text style={[styles.colorLabel, { color: theme.text.secondary }]}>{formattedColor}</Text>
          {item.formality_level ? (
            <Text style={[styles.separator, { color: theme.text.tertiary }]}> · </Text>
          ) : null}
          {item.formality_level ? (
            <Text style={[styles.colorLabel, { color: theme.text.secondary }]}>{item.formality_level}</Text>
          ) : null}
        </View>
        {(item.material || item.pattern) ? (
          <Text style={[styles.subDetail, { color: theme.text.tertiary }]} numberOfLines={1}>
            {[item.material, item.pattern !== 'solid' ? item.pattern : null].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      <View style={styles.listActions}>
        {onTryOn && localImage ? (
          <TouchableOpacity onPress={() => onTryOn(localImage)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <MaterialCommunityIcons name="hanger" size={20} color={theme.text.secondary} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity onPress={onToggleFavorite} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <HeartIcon
            size={20}
            color={item.is_favorite ? '#FF4D6D' : theme.text.secondary}
            filled={item.is_favorite}
          />
        </TouchableOpacity>
        <TouchableOpacity onPress={handleDelete} style={styles.deleteBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <DeleteIcon size={18} color={theme.text.secondary} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  // Grid card
  gridCard: {
    margin: 4,
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  gridColorBlock: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  colorBlockOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  gridActions: {
    position: 'absolute',
    top: 5,
    right: 5,
    flexDirection: 'column',
    gap: 4,
  },
  iconBtn: {
    width: 24,
    height: 24,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridDetails: {
    padding: 8,
  },

  // List card
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 5,
    overflow: 'hidden',
    borderRadius: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  listColorBlock: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  gridImage: {
    ...StyleSheet.absoluteFillObject,
  },
  listImage: {
    ...StyleSheet.absoluteFillObject,
  },
  listDetails: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  listActions: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 14,
    gap: 12,
  },
  deleteBtn: {
    marginTop: 2,
  },

  // Shared detail styles
  itemType: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
    textTransform: 'capitalize',
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  colorDot: {
    width: 8,
    height: 8,
    marginRight: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  colorLabel: {
    fontSize: 11,
    textTransform: 'capitalize',
  },
  separator: {
    fontSize: 13,
  },
  subDetail: {
    fontSize: 12,
    textTransform: 'capitalize',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 3,
    marginTop: 2,
  },
  tag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  tagAlt: {},
  tagText: {
    fontSize: 10,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  tagTextAlt: {},
});

export default WardrobeItem;
