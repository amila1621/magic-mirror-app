import { useState, useEffect, useCallback, useMemo } from 'react';
import { Dimensions } from 'react-native';

const { height: screenHeight } = Dimensions.get('window');

// Hook for optimized list rendering with virtualization
export const useOptimizedList = (data, itemHeight, options = {}) => {
  const {
    overscan = 5,
    initialNumToRender = 10,
    maxToRenderPerBatch = 10,
    windowSize = 10,
    removeClippedSubviews = true,
  } = options;

  const [scrollOffset, setScrollOffset] = useState(0);
  const [containerHeight, setContainerHeight] = useState(screenHeight);

  const visibleRange = useMemo(() => {
    const start = Math.floor(scrollOffset / itemHeight);
    const end = Math.ceil((scrollOffset + containerHeight) / itemHeight);
    
    return {
      start: Math.max(0, start - overscan),
      end: Math.min(data.length - 1, end + overscan),
    };
  }, [scrollOffset, containerHeight, itemHeight, data.length, overscan]);

  const visibleItems = useMemo(() => {
    return data.slice(visibleRange.start, visibleRange.end + 1);
  }, [data, visibleRange]);

  const onScroll = useCallback((event) => {
    const { contentOffset } = event.nativeEvent;
    setScrollOffset(contentOffset.y);
  }, []);

  const onLayout = useCallback((event) => {
    const { height } = event.nativeEvent.layout;
    setContainerHeight(height);
  }, []);

  const getItemLayout = useCallback((data, index) => ({
    length: itemHeight,
    offset: itemHeight * index,
    index,
  }), [itemHeight]);

  const keyExtractor = useCallback((item, index) => {
    return item.id || item.key || `${visibleRange.start + index}`;
  }, [visibleRange.start]);

  return {
    visibleItems,
    visibleRange,
    onScroll,
    onLayout,
    getItemLayout,
    keyExtractor,
    scrollEventThrottle: 16,
    removeClippedSubviews,
    initialNumToRender,
    maxToRenderPerBatch,
    windowSize,
  };
};