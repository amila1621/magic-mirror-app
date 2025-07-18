import React, { memo, useCallback, useMemo } from 'react';
import { FlatList, View, StyleSheet } from 'react-native';
import { useOptimizedList } from '../hooks/useOptimizedList';
import { prefetchImages } from '../utils/imageCache';

const OptimizedFlatList = memo(({
  data,
  renderItem,
  keyExtractor,
  itemHeight,
  onEndReached,
  onEndReachedThreshold = 0.1,
  prefetchImageUrls,
  ListHeaderComponent,
  ListFooterComponent,
  ListEmptyComponent,
  refreshing,
  onRefresh,
  style,
  contentContainerStyle,
  ...props
}) => {
  const {
    visibleItems,
    visibleRange,
    onScroll,
    onLayout,
    getItemLayout,
    keyExtractor: optimizedKeyExtractor,
    scrollEventThrottle,
    removeClippedSubviews,
    initialNumToRender,
    maxToRenderPerBatch,
    windowSize,
  } = useOptimizedList(data, itemHeight);

  // Prefetch images for visible items
  useMemo(() => {
    if (prefetchImageUrls && visibleItems.length > 0) {
      const imagesToPrefetch = visibleItems
        .map(item => prefetchImageUrls(item))
        .flat()
        .filter(Boolean);
      
      if (imagesToPrefetch.length > 0) {
        prefetchImages(imagesToPrefetch, 2);
      }
    }
  }, [visibleItems, prefetchImageUrls]);

  const memoizedRenderItem = useCallback(({ item, index }) => {
    const actualIndex = visibleRange.start + index;
    return renderItem({ item, index: actualIndex });
  }, [renderItem, visibleRange.start]);

  const memoizedKeyExtractor = useCallback((item, index) => {
    if (keyExtractor) {
      return keyExtractor(item, visibleRange.start + index);
    }
    return optimizedKeyExtractor(item, index);
  }, [keyExtractor, optimizedKeyExtractor, visibleRange.start]);

  const memoizedGetItemLayout = useCallback((data, index) => {
    return getItemLayout(data, index);
  }, [getItemLayout]);

  return (
    <FlatList
      data={visibleItems}
      renderItem={memoizedRenderItem}
      keyExtractor={memoizedKeyExtractor}
      getItemLayout={itemHeight ? memoizedGetItemLayout : undefined}
      onScroll={onScroll}
      onLayout={onLayout}
      scrollEventThrottle={scrollEventThrottle}
      removeClippedSubviews={removeClippedSubviews}
      initialNumToRender={initialNumToRender}
      maxToRenderPerBatch={maxToRenderPerBatch}
      windowSize={windowSize}
      onEndReached={onEndReached}
      onEndReachedThreshold={onEndReachedThreshold}
      ListHeaderComponent={ListHeaderComponent}
      ListFooterComponent={ListFooterComponent}
      ListEmptyComponent={ListEmptyComponent}
      refreshing={refreshing}
      onRefresh={onRefresh}
      style={[styles.container, style]}
      contentContainerStyle={contentContainerStyle}
      {...props}
    />
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

OptimizedFlatList.displayName = 'OptimizedFlatList';

export default OptimizedFlatList;