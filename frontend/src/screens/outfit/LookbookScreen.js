import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  Image, 
  TouchableOpacity, 
  SafeAreaView,
  ActivityIndicator
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes';
import { AddIcon, LookbookIcon } from '../../utils/MaterialIcons';

// Dummy data for saved outfits - would be replaced with API calls in production
const DUMMY_OUTFITS = [
  {
    id: '1',
    title: 'Summer Casual',
    imageUrl: 'https://example.com/outfit1.jpg',
    date: '2025-04-15',
    tags: ['casual', 'summer', 'daytime'],
  },
  {
    id: '2',
    title: 'Business Meeting',
    imageUrl: 'https://example.com/outfit2.jpg',
    date: '2025-04-10',
    tags: ['formal', 'business', 'professional'],
  },
  {
    id: '3',
    title: 'Night Out',
    imageUrl: 'https://example.com/outfit3.jpg',
    date: '2025-04-05',
    tags: ['evening', 'party', 'trendy'],
  },
];

const LookbookScreen = () => {
  const navigation = useNavigation();
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Simulate API call to fetch saved outfits
    const fetchOutfits = async () => {
      try {
        // In a real app, this would be an API call
        setTimeout(() => {
          setOutfits(DUMMY_OUTFITS);
          setLoading(false);
        }, 1000);
      } catch (error) {
        console.error('Error fetching outfits:', error);
        setLoading(false);
      }
    };

    fetchOutfits();
  }, []);

  const renderOutfitItem = ({ item }) => (
    <TouchableOpacity 
      style={styles.outfitCard}
      onPress={() => {
        // Navigate to outfit details screen (to be implemented)
        // navigation.navigate(SCREENS.OUTFIT_DETAILS, { outfitId: item.id });
      }}
    >
      <View style={styles.imageContainer}>
        {/* Placeholder image - would use actual outfit image in production */}
        <View style={styles.imagePlaceholder}>
          <Text style={styles.placeholderText}>Outfit Image</Text>
        </View>
      </View>
      <View style={styles.outfitInfo}>
        <Text style={styles.outfitTitle}>{item.title}</Text>
        <Text style={styles.outfitDate}>Saved on: {item.date}</Text>
        <View style={styles.tagsContainer}>
          {item.tags.map((tag, index) => (
            <View key={index} style={styles.tag}>
              <Text style={styles.tagText}>{tag}</Text>
            </View>
          ))}
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>My Lookbook</Text>
        <TouchableOpacity style={styles.addButton}>
          <AddIcon size={16} color={COLORS.white} style={styles.buttonIcon} />
          <Text style={styles.addButtonText}>New</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading your saved outfits...</Text>
        </View>
      ) : outfits.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>You haven't saved any outfits yet.</Text>
          <TouchableOpacity 
            style={styles.createButton}
            onPress={() => navigation.navigate(SCREENS.CAMERA)}
          >
            <Text style={styles.createButtonText}>Create Your First Look</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={outfits}
          keyExtractor={(item) => item.id}
          renderItem={renderOutfitItem}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  addButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  buttonIcon: {
    marginRight: 4,
  },
  addButtonText: {
    color: COLORS.white,
    fontWeight: '600',
  },
  listContainer: {
    padding: 16,
  },
  outfitCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    overflow: 'hidden',
  },
  imageContainer: {
    width: 120,
    height: 120,
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.lightGray,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    fontSize: 14,
    color: COLORS.text.secondary,
  },
  outfitInfo: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  outfitTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 4,
  },
  outfitDate: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  tag: {
    backgroundColor: COLORS.lightGray,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 16,
    marginRight: 6,
    marginBottom: 6,
  },
  tagText: {
    fontSize: 12,
    color: COLORS.text.secondary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: COLORS.text.secondary,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyText: {
    fontSize: 18,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  createButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default LookbookScreen;