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
import { BackIcon, AddIcon, LookbookIcon } from '../../utils/MaterialIcons';
import outfitApi from '../../api/outfitApi';

const LookbookScreen = () => {
  const navigation = useNavigation();
  const [outfits, setOutfits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchLookbook();
  }, []);

  const fetchLookbook = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await outfitApi.getLookbook();
      
      if (response && response.data && response.data.success) {
        // API returns data in the 'data' field of the response
        setOutfits(response.data.data.data || []);
      } else if (response && response.data) {
        // Directly access response.data if it's an array
        setOutfits(response.data || []);
      } else {
        setError('Unexpected API response format');
        setOutfits([]);
      }
    } catch (error) {
      console.error('Error fetching lookbook:', error);
      setError('Failed to load lookbook data. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Unknown date';
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
  };

  const renderOutfitItem = ({ item }) => {
    // Extract tags as strings
    const tagNames = item.tags 
      ? item.tags.map(tag => typeof tag === 'string' ? tag : tag.name)
      : [];

    return (
      <TouchableOpacity 
        style={styles.outfitCard}
        onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { id: item.id })}
      >
        <View style={styles.imageContainer}>
          {item.image_path || item.image_url ? (
            <Image
              source={{ uri: item.image_path || item.image_url }}
              style={styles.outfitImage}
              defaultSource={require('../../../assets/images/placeholder-outfit.png')}
            />
          ) : (
            <View style={styles.imagePlaceholder}>
              <Text style={styles.placeholderText}>Outfit Image</Text>
            </View>
          )}
        </View>
        <View style={styles.outfitInfo}>
          <Text style={styles.outfitTitle}>
            {item.title || 'Saved Outfit'}
          </Text>
          <Text style={styles.outfitDate}>
            Saved on: {formatDate(item.created_at)}
          </Text>
          <View style={styles.tagsContainer}>
            {tagNames.slice(0, 3).map((tag, index) => (
              <View key={index} style={styles.tag}>
                <Text style={styles.tagText}>{tag}</Text>
              </View>
            ))}
            {tagNames.length > 3 && (
              <View style={styles.tag}>
                <Text style={styles.tagText}>+{tagNames.length - 3} more</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.text.primary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Lookbook</Text>
        <TouchableOpacity 
          style={styles.addButton}
          onPress={() => navigation.navigate(SCREENS.CAMERA)}
        >
          <AddIcon size={16} color={COLORS.white} style={styles.buttonIcon} />
          <Text style={styles.addButtonText}>New</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading your saved outfits...</Text>
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity 
            style={styles.retryButton}
            onPress={fetchLookbook}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : outfits.length === 0 ? (
        <View style={styles.emptyContainer}>
          <LookbookIcon size={64} color={COLORS.lightGray} style={{marginBottom: 20}} />
          <Text style={styles.emptyTitle}>No Saved Outfits</Text>
          <Text style={styles.emptyText}>You haven't saved any outfits to your lookbook yet.</Text>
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
          keyExtractor={(item) => item.id.toString()}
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
  outfitImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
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
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 16,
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
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.red,
    marginBottom: 8,
  },
  errorText: {
    fontSize: 16,
    color: COLORS.text.secondary,
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
  },
  retryButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default LookbookScreen;