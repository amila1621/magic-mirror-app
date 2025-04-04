// src/components/camera/PhotoPreview.js
import React, { useState } from 'react';
import { 
  View, 
  Image, 
  StyleSheet, 
  TouchableOpacity, 
  Text,
  ActivityIndicator,
  Dimensions
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import Button from '../common/Button';
import { imageService } from '../../services/imageService';

const { width } = Dimensions.get('window');

const PhotoPreview = ({ photo, onConfirm, onRetake, onCancel }) => {
  const [occasion, setOccasion] = useState('casual');
  const [isProcessing, setIsProcessing] = useState(false);
  const occasions = ['casual', 'formal', 'business', 'party', 'sport'];

  const handleConfirm = async () => {
    setIsProcessing(true);
    try {
      // Optimize image before sending it to the backend
      const optimizedPhoto = await imageService.optimizeImage(photo.uri);
      
      // Pass optimized photo and selected occasion to parent component
      onConfirm({
        uri: optimizedPhoto,
        occasion
      });
    } catch (error) {
      console.error('Error processing image:', error);
      setIsProcessing(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerButton} onPress={onCancel}>
          <Ionicons name="close" size={28} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Preview</Text>
        <View style={styles.spacer} />
      </View>

      <Image source={{ uri: photo.uri }} style={styles.preview} />

      <View style={styles.occasionContainer}>
        <Text style={styles.occasionTitle}>What's the occasion?</Text>
        <View style={styles.occasionOptions}>
          {occasions.map((item) => (
            <TouchableOpacity
              key={item}
              style={[
                styles.occasionTag,
                occasion === item && styles.occasionTagSelected
              ]}
              onPress={() => setOccasion(item)}
            >
              <Text 
                style={[
                  styles.occasionText,
                  occasion === item && styles.occasionTextSelected
                ]}
              >
                {item.charAt(0).toUpperCase() + item.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.buttonContainer}>
        <Button 
          title="Retake" 
          onPress={onRetake} 
          type="secondary"
          containerStyle={styles.button}
        />
        <Button 
          title="Analyze Outfit" 
          onPress={handleConfirm} 
          containerStyle={styles.button}
          disabled={isProcessing}
        >
          {isProcessing && (
            <ActivityIndicator 
              size="small" 
              color={colors.white} 
              style={styles.loader} 
            />
          )}
        </Button>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  headerButton: {
    padding: 8,
  },
  title: {
    ...typography.h2,
    color: colors.text,
  },
  spacer: {
    width: 44, // Match the width of the close button for proper centering
  },
  preview: {
    width: width,
    height: width * 4/3, // Maintain the 4:3 aspect ratio
    resizeMode: 'contain',
  },
  occasionContainer: {
    padding: 16,
  },
  occasionTitle: {
    ...typography.h3,
    marginBottom: 12,
    color: colors.text,
  },
  occasionOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 8,
  },
  occasionTag: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.lightGray,
    marginRight: 8,
    marginBottom: 8,
  },
  occasionTagSelected: {
    backgroundColor: colors.primary,
  },
  occasionText: {
    ...typography.body,
    color: colors.text,
  },
  occasionTextSelected: {
    color: colors.white,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    marginBottom: 16,
  },
  button: {
    flex: 1,
    marginHorizontal: 8,
  },
  loader: {
    marginLeft: 8,
  },
});

export default PhotoPreview;