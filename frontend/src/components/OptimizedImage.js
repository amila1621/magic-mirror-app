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
  const [imageUri, setImageUri] = useState(source?.uri || source);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    
    const loadImage = async () => {
      if (!source?.uri && !source) return;
      
      setLoading(true);
      setError(false);
      
      try {
        const uri = source?.uri || source;
        const optimizedUri = await imageCache.getOptimizedImageUri(uri);
        
        if (isMounted) {
          setImageUri(optimizedUri);
        }
      } catch (err) {
        console.warn('Error loading optimized image:', err);
        if (isMounted) {
          setError(true);
          setLoading(false);
        }
      }
    };

    loadImage();

    return () => {
      isMounted = false;
    };
  }, [source]);

  const handleLoad = (event) => {
    setLoading(false);
    setError(false);
    onLoad?.(event);
  };

  const handleError = (event) => {
    setLoading(false);
    setError(true);
    onError?.(event);
  };

  const imageSource = typeof imageUri === 'string' ? { uri: imageUri } : imageUri;

  return (
    <View style={[styles.container, style]}>
      {imageSource && (
        <Image
          source={imageSource}
          style={[StyleSheet.absoluteFillObject, { resizeMode }]}
          onLoad={handleLoad}
          onError={handleError}
          {...props}
        />
      )}
      
      {loading && showLoading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={COLORS.primary} />
        </View>
      )}
      
      {error && placeholder && (
        <View style={styles.placeholderContainer}>
          {placeholder}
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
  placeholderContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.gray[100],
  },
});

OptimizedImage.displayName = 'OptimizedImage';

export default OptimizedImage;