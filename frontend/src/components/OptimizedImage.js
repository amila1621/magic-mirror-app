import React, { useState, useEffect, memo } from 'react';
import { Image, View, StyleSheet, ActivityIndicator } from 'react-native';
import { imageCache } from '../utils/imageCache';
import { COLORS } from '../constants/colors';

const OptimizedImage = memo(({ 
  source, 
  style, 
  resizeMode = 'cover',
  placeholder,
  showLoading = true,
  onLoad,
  onError,
  ...props 
}) => {
  const uri = source?.uri || source;
  const isLocalImage = typeof uri === 'number';
  
  const [imageUri, setImageUri] = useState(uri);
  const [loading, setLoading] = useState(!isLocalImage); // Local images don't need loading
  const [error, setError] = useState(false);

  useEffect(() => {
    if (isLocalImage) {
      // Local images load immediately
      setImageUri(uri);
      setLoading(false);
      return;
    }

    if (!uri || typeof uri !== 'string') {
      setLoading(false);
      return;
    }

    let isMounted = true;
    let timeoutId;

    const loadRemoteImage = async () => {
      try {
        setLoading(true);
        setError(false);

        // Timeout after 15 seconds (increased for slower connections)
        timeoutId = setTimeout(() => {
          if (isMounted && loading) {
            console.warn('Image loading timeout:', uri);
            // Don't set error state, just stop loading indicator
            setLoading(false);
          }
        }, 15000);

        const optimizedUri = await imageCache.getOptimizedImageUri(uri);

        if (isMounted) {
          setImageUri(optimizedUri);
        }
      } catch (err) {
        if (isMounted) {
          console.warn('Error loading image:', err.message);
          setError(true);
          setLoading(false);
        }
      }
    };

    loadRemoteImage();

    return () => {
      isMounted = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [uri, isLocalImage]);

  const handleLoad = () => {
    setLoading(false);
    setError(false);
    onLoad?.();
  };

  const handleError = (e) => {
    setLoading(false);
    setError(true);
    onError?.(e);
  };

  const showPlaceholder = (error || !imageUri) && placeholder;

  return (
    <View style={[styles.container, style]}>
      {showPlaceholder ? (
        <Image
          source={placeholder}
          style={StyleSheet.absoluteFillObject}
          resizeMode={resizeMode}
        />
      ) : (
        <Image
          source={imageUri}
          style={StyleSheet.absoluteFillObject}
          resizeMode={resizeMode}
          onLoad={handleLoad}
          onError={handleError}
          {...props}
        />
      )}

      {loading && showLoading && !showPlaceholder && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.gray[100],
    overflow: 'hidden',
  },
  loadingContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.gray[100],
  },
});

OptimizedImage.displayName = 'OptimizedImage';

export default OptimizedImage;