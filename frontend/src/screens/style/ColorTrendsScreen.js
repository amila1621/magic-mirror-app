import React from 'react';
import { View, Text, StyleSheet, SafeAreaView, TouchableOpacity, FlatList } from 'react-native';
import { COLORS } from '../../constants/colors';
import { BackIcon, ColorLensIcon } from '../../utils/MaterialIcons';

const ColorTrendsScreen = ({ route, navigation }) => {
  // Extract the colorId from navigation params
  const { colorId } = route.params || {};
  
  const colorTrends = [
    { id: '1', name: 'Coral', color: COLORS.primary },
    { id: '2', name: 'Mint', color: COLORS.mint },
    { id: '3', name: 'Periwinkle', color: COLORS.periwinkle },
    { id: '4', name: 'Mulberry', color: COLORS.accent },
    { id: '5', name: 'Deep Teal', color: COLORS.deepTeal }
  ];

  const renderColorItem = ({ item }) => (
    <View style={[styles.colorItem, { backgroundColor: item.color }]}>
      <Text style={styles.colorName}>{item.name}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Color Trends</Text>
        <View style={styles.placeholderRight} />
      </View>

      <View style={styles.content}>
        {colorId ? (
          <View style={styles.singleColorContainer}>
            <Text style={styles.title}>Selected Color</Text>
            <View 
              style={[
                styles.colorItem, 
                styles.singleColor,
                { backgroundColor: colorTrends.find(c => c.id === colorId)?.color || COLORS.primary }
              ]}
            >
              <Text style={styles.colorName}>
                {colorTrends.find(c => c.id === colorId)?.name || 'Color'}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <Text style={styles.title}>Trending Colors</Text>
            <FlatList
              data={colorTrends}
              renderItem={renderColorItem}
              keyExtractor={item => item.id}
              contentContainerStyle={styles.colorList}
            />
          </>
        )}
      </View>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
  },
  backButton: {
    padding: 8,
  },
  backButtonText: {
    fontSize: 16,
    color: COLORS.primary,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.text.primary,
  },
  placeholderRight: {
    width: 40,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: COLORS.text.primary,
    marginBottom: 20,
  },
  colorList: {
    paddingBottom: 20,
  },
  colorItem: {
    height: 80,
    borderRadius: 12,
    marginBottom: 16,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  colorName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: COLORS.white,
    textShadowColor: 'rgba(0, 0, 0, 0.2)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 2,
  },
  singleColorContainer: {
    alignItems: 'center',
  },
  singleColor: {
    width: 200,
    height: 200,
    borderRadius: 100,
  },
});

export default ColorTrendsScreen;