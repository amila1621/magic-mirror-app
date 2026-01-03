import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Image
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { HeartIcon, DeleteIcon, StarIcon } from '../../utils/MaterialIcons';

const WardrobeItem = ({ item, gridView, onToggleFavorite, onDelete }) => {
  const getColorDisplay = (colorHex, colorName) => {
    if (colorHex && colorHex !== '#000000') {
      return (
        <View style={styles.colorRow}>
          <View style={[styles.colorSwatch, { backgroundColor: colorHex }]} />
          <Text style={styles.colorText}>{colorName || 'Unknown'}</Text>
        </View>
      );
    }
    return (
      <Text style={styles.colorText}>{colorName || 'Unknown color'}</Text>
    );
  };

  const getOccasionText = (occasions) => {
    if (!occasions || occasions.length === 0) return 'Any occasion';
    if (typeof occasions === 'string') {
      try {
        occasions = JSON.parse(occasions);
      } catch {
        return occasions;
      }
    }
    if (Array.isArray(occasions)) {
      return occasions.slice(0, 2).join(', ') + (occasions.length > 2 ? '...' : '');
    }
    return 'Any occasion';
  };

  const handleDelete = () => {
    Alert.alert(
      'Delete Item',
      `Remove this ${item.item_type} from your wardrobe?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: onDelete }
      ]
    );
  };

  const containerStyle = gridView ? styles.gridContainer : styles.listContainer;
  const contentStyle = gridView ? styles.gridContent : styles.listContent;

  return (
    <View style={containerStyle}>
      <View style={contentStyle}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerInfo}>
            <Text style={styles.itemType} numberOfLines={1}>
              {item.item_type?.charAt(0).toUpperCase() + item.item_type?.slice(1) || 'Item'}
            </Text>
            {item.brand && (
              <Text style={styles.brand} numberOfLines={1}>{item.brand}</Text>
            )}
          </View>
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={onToggleFavorite}
            >
              <HeartIcon 
                size={20} 
                color={item.is_favorite ? COLORS.error.text : COLORS.text.secondary}
                filled={item.is_favorite}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionButton}
              onPress={handleDelete}
            >
              <DeleteIcon size={18} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Outfit Image */}
        {item.outfit?.image_path && (
          <View style={styles.imageContainer}>
            <Image 
              source={{ uri: item.outfit.image_path }}
              style={[styles.outfitImage, gridView ? styles.gridImage : styles.listImage]}
              resizeMode="cover"
            />
            <View style={styles.imageOverlay}>
              <Text style={styles.imageLabel}>From outfit</Text>
            </View>
          </View>
        )}

        {/* Color */}
        <View style={styles.section}>
          {getColorDisplay(item.primary_color_hex, item.primary_color)}
        </View>

        {/* Details */}
        <View style={styles.details}>
          {item.style_category && (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{item.style_category}</Text>
            </View>
          )}
          {item.formality_level && (
            <View style={styles.tag}>
              <Text style={styles.tagText}>{item.formality_level}</Text>
            </View>
          )}
        </View>

        {/* Occasions */}
        <Text style={styles.occasions} numberOfLines={gridView ? 2 : 1}>
          {getOccasionText(item.suitable_occasions)}
        </Text>

        {/* Footer */}
        <View style={styles.footer}>
          {item.pattern && item.pattern !== 'solid' && (
            <Text style={styles.pattern}>{item.pattern}</Text>
          )}
          {item.material && (
            <Text style={styles.material}>{item.material}</Text>
          )}
        </View>

        {/* Updated timestamp */}
        <Text style={styles.timestamp}>
          Added {new Date(item.created_at).toLocaleDateString()}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  gridContainer: {
    flex: 1,
    margin: 8,
  },
  listContainer: {
    marginVertical: 6,
    marginHorizontal: 4,
  },
  gridContent: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    minHeight: 280,
  },
  listContent: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    flexDirection: 'column',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  headerInfo: {
    flex: 1,
    marginRight: 8,
  },
  itemType: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  brand: {
    fontSize: 14,
    color: COLORS.text.secondary,
    fontStyle: 'italic',
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    padding: 4,
  },
  imageContainer: {
    position: 'relative',
    marginBottom: 12,
    borderRadius: 8,
    overflow: 'hidden',
  },
  outfitImage: {
    borderRadius: 8,
    backgroundColor: COLORS.lightGray,
  },
  gridImage: {
    width: '100%',
    height: 120,
  },
  listImage: {
    width: '100%',
    height: 100,
  },
  imageOverlay: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  imageLabel: {
    color: COLORS.white,
    fontSize: 10,
    fontWeight: '500',
  },
  section: {
    marginBottom: 12,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  colorSwatch: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginRight: 8,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  colorText: {
    fontSize: 16,
    color: COLORS.text.primary,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  details: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  tag: {
    backgroundColor: COLORS.primary + '20',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  tagText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  occasions: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 12,
    textTransform: 'capitalize',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  pattern: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textTransform: 'capitalize',
  },
  material: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textTransform: 'capitalize',
  },
  timestamp: {
    fontSize: 11,
    color: COLORS.text.tertiary,
    marginTop: 'auto',
  },
});

export default WardrobeItem;