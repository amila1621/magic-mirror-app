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
import { useTheme } from '../../utils/ThemeContext';
import { makeEditorialStyles } from '../../design-system/editorial';
import { SCREENS } from '../../constants/routes'; // Import SCREENS constants
import { FilterIcon, CalendarIcon } from '../../utils/Icons';
import { userApi } from '../../api';
import { getCurrentBaseUrl } from '../../api/apiClient';
import { AppHeader } from '../../components';

const HistoryScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const { theme, isDarkMode } = useTheme();
  const E = makeEditorialStyles(theme, isDarkMode);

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
      style={[S.historyItem, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)' }]}
      onPress={() => navigation.navigate(SCREENS.OUTFIT_DETAILS, { id: item.id })} // Use SCREENS constant
    >
      <Image
        source={{ uri: (() => {
          const raw = item.image_url || item.imageUrl;
          if (!raw) return undefined;
          if (raw.startsWith('http')) return raw;
          return `${getCurrentBaseUrl().replace('/api/v1', '')}${raw}`;
        })() }}
        style={S.historyImage}
        defaultSource={require('../../../assets/images/placeholder-outfit.png')}
      />
      <View style={S.historyContent}>
        <Text style={[E.label, { marginBottom: 5 }]}>{formatDate(item.date)}</Text>
        <Text style={[E.subheading, { fontSize: 15, letterSpacing: 1, marginBottom: 5 }]}>{item.title}</Text>
        <Text style={[E.bodySmall, { marginBottom: 12 }]} numberOfLines={2}>
          {item.summary}
        </Text>
        <View style={[E.pill, item.type !== 'analysis' && E.pillPrimary]}>
          <Text style={[E.pillTxt, item.type !== 'analysis' && E.pillPrimaryTxt]}>
            {item.type === 'analysis' ? t('analysis.quickScore.title').toUpperCase() : t('common.done').toUpperCase()}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );

  const EmptyListComponent = () => {
    if (loading) {
      return (
        <View style={E.emptyWrap}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[E.emptySub, { marginTop: 16 }]}>{t('common.loading')}</Text>
        </View>
      );
    }

    if (error) {
      return (
        <View style={E.emptyWrap}>
          <Text style={E.emptyTitle}>{t('common.error').toUpperCase()}</Text>
          <Text style={E.emptySub}>{error}</Text>
          <TouchableOpacity
            style={[E.btnFilled, E.btnFullWidth, { marginTop: 16 }]}
            onPress={() => fetchHistory()}
          >
            <Text style={E.btnText}>{t('common.retry').toUpperCase()}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={E.emptyWrap}>
        <Text style={E.emptyTitle}>{t('history.empty').toUpperCase()}</Text>
        <Text style={E.emptySub}>
          {t('history.empty')}
        </Text>
        <TouchableOpacity
          style={[E.btnFilled, { marginTop: 16, paddingHorizontal: 28 }]}
          onPress={() => navigation.navigate('Main', { screen: SCREENS.CAMERA })}
        >
          <Text style={E.btnText}>{t('home.analyzeOutfit').toUpperCase()}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={E.container}>
      <AppHeader
        title={t('history.title')}
        onBackPress={() => navigation.goBack()}
        rightComponent={
          <TouchableOpacity style={S.filterButton}>
            <FilterIcon size={24} color={theme.white} />
          </TouchableOpacity>
        }
      />

      <View style={[S.filterTabs, { backgroundColor: theme.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: isDarkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)' }]}>
        <TouchableOpacity
          style={[S.filterTab, filter === 'all' && { backgroundColor: theme.text.primary }]}
          onPress={() => setFilter('all')}
        >
          <Text
            style={[
              E.label,
              { letterSpacing: 1.5 },
              filter === 'all' && { color: theme.white },
            ]}
          >
            {t('wardrobe.filters.all').toUpperCase()}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[S.filterTab, filter === 'week' && { backgroundColor: theme.text.primary }]}
          onPress={() => setFilter('week')}
        >
          <Text
            style={[
              E.label,
              { letterSpacing: 1.5 },
              filter === 'week' && { color: theme.white },
            ]}
          >
            {t('history.thisWeek').toUpperCase()}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[S.filterTab, filter === 'month' && { backgroundColor: theme.text.primary }]}
          onPress={() => setFilter('month')}
        >
          <Text
            style={[
              E.label,
              { letterSpacing: 1.5 },
              filter === 'month' && { color: theme.white },
            ]}
          >
            {t('history.thisMonth').toUpperCase()}
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={historyItems}
        renderItem={renderHistoryItem}
        keyExtractor={item => item.id.toString()}
        contentContainerStyle={S.listContent}
        ListEmptyComponent={EmptyListComponent}
      />
    </SafeAreaView>
  );
};

const S = StyleSheet.create({
  filterButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterTabs: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  filterTab: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginRight: 8,
  },
  listContent: {
    paddingHorizontal: 0,
  },
  historyItem: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  historyImage: {
    width: 90,
    height: 120,
    marginRight: 16,
  },
  historyContent: {
    flex: 1,
    justifyContent: 'flex-start',
  },
});

export default HistoryScreen;
