import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  SafeAreaView,
  ActivityIndicator,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { COLORS } from '../../constants/colors';
import { SCREENS } from '../../constants/routes'; // Import SCREENS constants
import { FilterIcon, CalendarIcon } from '../../utils/Icons';
import { userApi } from '../../api';
import { getCurrentBaseUrl } from '../../api/apiClient';
import { AppHeader } from '../../components';

const HistoryScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [historyItems, setHistoryItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all', 'week', 'month'
  const [error, setError] = useState(null);

  const mapOutfitToHistoryItem = (outfit) => {
    const title = outfit.occasion
      ? outfit.occasion.charAt(0).toUpperCase() + outfit.occasion.slice(1) + ' Outfit'
      : 'Outfit Analysis';

    const styleNote = outfit.insights?.style_assessment?.style_notes
      ?? outfit.insights?.overview ?? null;
    const score = outfit.quick_score_results?.overall_score ?? outfit.analysis_confidence;
    const summary = styleNote
      ?? (score != null ? `Style score: ${Math.round(score * 100)}%` : 'No summary available.');

    return {
      ...outfit,
      date: outfit.created_at,
      title,
      summary,
      type: outfit.is_favorite ? 'saved' : 'analysis',
    };
  };

  useEffect(() => {
    // Fetch history data from the API
    const fetchHistory = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await userApi.getActivityHistory(filter);

        if (response && response.data && Array.isArray(response.data)) {
          setHistoryItems(response.data.map(mapOutfitToHistoryItem));
        } else if (response && response.data && response.data.success && Array.isArray(response.data.data)) {
          // Handle nested response structure
          setHistoryItems(response.data.data.map(mapOutfitToHistoryItem));
        } else {
          console.warn('Unexpected API response format:', response);
          setHistoryItems([]);
        }

        setLoading(false);
      } catch (error) {
        console.error('Error fetching history:', error);
        setError('Failed to load history. Please try again later.');
        setLoading(false);
      }
    };
    
    fetchHistory();
  }, [filter]);
  
  const formatDate = (dateString) => {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(dateString).toLocaleDateString(undefined, options);
  };
  
  const renderHistoryItem = ({ item }) => (
    <TouchableOpacity
      style={styles.historyItem}
      onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { id: item.id })} // Use SCREENS constant
    >
      <Image
        source={{ uri: (() => {
          const raw = item.image_url || item.imageUrl;
          if (!raw) return undefined;
          if (raw.startsWith('http')) return raw;
          return `${getCurrentBaseUrl().replace('/api/v1', '')}${raw}`;
        })() }}
        style={styles.historyImage}
        defaultSource={require('../../../assets/images/placeholder-outfit.png')}
      />
      <View style={styles.historyContent}>
        <Text style={styles.historyDate}>{formatDate(item.date)}</Text>
        <Text style={styles.historyTitle}>{item.title}</Text>
        <Text style={styles.historySummary} numberOfLines={2}>
          {item.summary}
        </Text>
        <View style={styles.historyBadge}>
          <Text style={styles.historyBadgeText}>
            {item.type === 'analysis' ? `📊 ${t('analysis.quickScore.title')}` : `💾 ${t('common.done')}`}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
  
  const EmptyListComponent = () => {
    if (loading) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={[styles.emptyText, {marginTop: 16}]}>{t('common.loading')}</Text>
        </View>
      );
    }
    
    if (error) {
      return (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyTitle}>{t('common.error')}</Text>
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity
            style={styles.emptyButton}
            onPress={() => fetchHistory()}
          >
            <Text style={styles.emptyButtonText}>{t('common.retry')}</Text>
          </TouchableOpacity>
        </View>
      );
    }
    
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>{t('history.empty')}</Text>
        <Text style={styles.emptyText}>
          {t('history.empty')}
        </Text>
        <TouchableOpacity
          style={styles.emptyButton}
          onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
        >
          <Text style={styles.emptyButtonText}>{t('home.analyzeOutfit')}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <AppHeader
        title={t('history.title')}
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <TouchableOpacity style={styles.filterButton}>
            <FilterIcon size={24} color={COLORS.white} />
          </TouchableOpacity>
        }
      />
      
      <View style={styles.filterTabs}>
        <TouchableOpacity
          style={[styles.filterTab, filter === 'all' && styles.filterTabActive]}
          onPress={() => setFilter('all')}
        >
          <Text 
            style={[
              styles.filterText, 
              filter === 'all' && styles.filterTextActive
            ]}
          >
            {t('wardrobe.filters.all')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterTab, filter === 'week' && styles.filterTabActive]}
          onPress={() => setFilter('week')}
        >
          <Text
            style={[
              styles.filterText,
              filter === 'week' && styles.filterTextActive
            ]}
          >
            {/* TODO: add translation key for "This Week" filter */}This Week
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterTab, filter === 'month' && styles.filterTabActive]}
          onPress={() => setFilter('month')}
        >
          <Text
            style={[
              styles.filterText,
              filter === 'month' && styles.filterTextActive
            ]}
          >
            {/* TODO: add translation key for "This Month" filter */}This Month
          </Text>
        </TouchableOpacity>
      </View>
      
      <FlatList
        data={historyItems}
        renderItem={renderHistoryItem}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={EmptyListComponent}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  filterButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTabs: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  filterTab: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    marginRight: 10,
  },
  filterTabActive: {
    backgroundColor: COLORS.primary,
  },
  filterText: {
    color: COLORS.text.primary,
    fontWeight: '500',
  },
  filterTextActive: {
    color: COLORS.white,
    fontWeight: '600',
  },
  listContent: {
    padding: 15,
  },
  historyItem: {
    flexDirection: 'row',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    overflow: 'hidden',
  },
  historyImage: {
    width: 100,
    height: 'auto',
    aspectRatio: 3/4,
    borderRadius: 0,
  },
  historyContent: {
    flex: 1,
    padding: 15,
    justifyContent: 'space-between',
  },
  historyDate: {
    fontSize: 12,
    color: COLORS.text.tertiary,
    marginBottom: 5,
  },
  historyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.text.primary,
    marginBottom: 5,
  },
  historySummary: {
    fontSize: 14,
    color: COLORS.text.secondary,
    marginBottom: 15,
  },
  historyBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: COLORS.lightGray,
  },
  historyBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.text.primary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
    paddingHorizontal: 30,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 10,
  },
  emptyText: {
    fontSize: 16,
    textAlign: 'center',
    color: COLORS.text.secondary,
    marginBottom: 25,
  },
  emptyButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: COLORS.primary,
    borderRadius: 8,
  },
  emptyButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.white,
  },
});

export default HistoryScreen;