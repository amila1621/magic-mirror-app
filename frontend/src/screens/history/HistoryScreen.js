import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  SafeAreaView,
} from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, FilterIcon, CalendarIcon } from '../../utils/MaterialIcons';
import { userApi } from '../../api';

const HistoryScreen = ({ navigation }) => {
  const [historyItems, setHistoryItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all', 'week', 'month'

  useEffect(() => {
    // Fetch history data
    const fetchHistory = async () => {
      try {
        setLoading(true);
        // In a real app, you'd fetch from your API with proper filtering
        // For now, we'll just use userApi.getUserActivity as a placeholder
        const response = await userApi.getUserActivity();
        
        // This is sample data - in production, you'd get this from your API
        const mockHistoryData = [
          {
            id: '1',
            date: '2023-05-15',
            imageUrl: 'https://via.placeholder.com/150',
            type: 'analysis',
            title: 'Casual Outfit Analysis',
            summary: 'Casual style with modern elements, good color coordination.'
          },
          {
            id: '2',
            date: '2023-05-12',
            imageUrl: 'https://via.placeholder.com/150',
            type: 'analysis',
            title: 'Business Meeting Look',
            summary: 'Professional attire with clean lines and subdued tones.'
          },
          {
            id: '3',
            date: '2023-05-08',
            imageUrl: 'https://via.placeholder.com/150',
            type: 'saved',
            title: 'Saved to Lookbook',
            summary: 'Casual Friday outfit saved to your collection.'
          },
          {
            id: '4',
            date: '2023-05-03',
            imageUrl: 'https://via.placeholder.com/150',
            type: 'analysis',
            title: 'Evening Event Outfit',
            summary: 'Formal attire suitable for evening events and gatherings.'
          },
          {
            id: '5',
            date: '2023-04-29',
            imageUrl: 'https://via.placeholder.com/150',
            type: 'saved',
            title: 'Saved to Lookbook',
            summary: 'Weekend casual outfit saved to your collection.'
          }
        ];
        
        setHistoryItems(mockHistoryData);
        setLoading(false);
      } catch (error) {
        console.error('Error fetching history:', error);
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
      onPress={() => navigation.navigate('OutfitDetails', { id: item.id })}
    >
      <Image source={{ uri: item.imageUrl }} style={styles.historyImage} />
      <View style={styles.historyContent}>
        <Text style={styles.historyDate}>{formatDate(item.date)}</Text>
        <Text style={styles.historyTitle}>{item.title}</Text>
        <Text style={styles.historySummary} numberOfLines={2}>
          {item.summary}
        </Text>
        <View style={styles.historyBadge}>
          <Text style={styles.historyBadgeText}>
            {item.type === 'analysis' ? '📊 Analysis' : '💾 Saved'}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
  
  const EmptyListComponent = () => (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyTitle}>No History Yet</Text>
      <Text style={styles.emptyText}>
        Your outfit analysis and saved looks history will appear here.
      </Text>
      <TouchableOpacity
        style={styles.emptyButton}
        onPress={() => navigation.navigate('Camera')}
      >
        <Text style={styles.emptyButtonText}>Analyze an Outfit</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <BackIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Your History</Text>
        <TouchableOpacity style={styles.filterButton}>
          <FilterIcon size={24} color={COLORS.white} />
        </TouchableOpacity>
      </View>
      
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
            All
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
            This Week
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
            This Month
          </Text>
        </TouchableOpacity>
      </View>
      
      <FlatList
        data={historyItems}
        renderItem={renderHistoryItem}
        keyExtractor={item => item.id}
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primary,
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  backButton: {
    width: 30,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
  },
  filterButton: {
    width: 30,
    alignItems: 'flex-end',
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