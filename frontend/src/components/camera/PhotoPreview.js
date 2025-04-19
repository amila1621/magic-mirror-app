// Photo preview component for Fashion Insight App
import React, { useState } from 'react';
import { 
  StyleSheet, 
  View, 
  Image, 
  Text, 
  TouchableOpacity, 
  ScrollView,
  ActivityIndicator 
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { NEUTRAL, PRIMARY, SEMANTIC } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';
import { APP_SETTINGS } from '../../constants/config';
import Button from '../common/Button';
import TextInput from '../common/TextInput';

/**
 * Component for previewing and confirming a captured outfit photo
 * Allows adding context like occasion before proceeding to analysis
 * 
 * @param {object} props - Component props
 * @param {object} props.photo - The captured photo object from Camera
 * @param {function} props.onConfirm - Function called with the processed photo and metadata
 * @param {function} props.onRetake - Function called when user wants to retake the photo
 * @param {function} props.onCancel - Function called when user cancels
 * @param {boolean} props.processing - Whether the photo is being processed
 */
const PhotoPreview = ({
  photo,
  onConfirm,
  onRetake,
  onCancel,
  processing = false,
}) => {
  // State for metadata
  const [occasion, setOccasion] = useState('');
  const [season, setSeason] = useState('');
  const [notes, setNotes] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Process and confirm photo
  const handleConfirm = async () => {
    if (!photo || isProcessing) return;
    
    setIsProcessing(true);
    
    try {
      // Process the image to optimize for upload
      const processedImage = await ImageManipulator.manipulateAsync(
        photo.uri,
        [
          { resize: { width: 1080 } }, // Resize to reasonable dimensions
        ],
        {
          compress: APP_SETTINGS.IMAGE_QUALITY, // Compress to reduce file size
          format: ImageManipulator.SaveFormat.JPEG,
        }
      );
      
      // Prepare metadata
      const metadata = {
        occasion: occasion.trim() || null,
        season: season.trim() || null,
        notes: notes.trim() || null,
        originalWidth: photo.width,
        originalHeight: photo.height,
        timestamp: new Date().toISOString(),
      };
      
      // Call the confirm handler with processed image and metadata
      if (onConfirm) {
        onConfirm(processedImage, metadata);
      }
    } catch (error) {
      console.error('Error processing image:', error);
      // Continue anyway with the original photo
      if (onConfirm) {
        onConfirm(photo, {
          occasion: occasion.trim() || null,
          season: season.trim() || null,
          notes: notes.trim() || null,
          timestamp: new Date().toISOString(),
        });
      }
    } finally {
      setIsProcessing(false);
    }
  };
  
  // Predefined occasion options
  const occasionOptions = [
    'Casual', 'Work', 'Formal', 'Workout', 'Date', 'Party'
  ];
  
  // Predefined season options
  const seasonOptions = [
    'Spring', 'Summer', 'Fall', 'Winter'
  ];
  
  // Render occasion selection chips
  const renderOccasionChips = () => {
    return (
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsContainer}
      >
        {occasionOptions.map((item) => (
          <TouchableOpacity
            key={item}
            style={[
              styles.chip,
              occasion === item && styles.selectedChip
            ]}
            onPress={() => setOccasion(item)}
          >
            <Text 
              style={[
                styles.chipText,
                occasion === item && styles.selectedChipText
              ]}
            >
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  };
  
  // Render season selection chips
  const renderSeasonChips = () => {
    return (
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsContainer}
      >
        {seasonOptions.map((item) => (
          <TouchableOpacity
            key={item}
            style={[
              styles.chip,
              season === item && styles.selectedChip
            ]}
            onPress={() => setSeason(item)}
          >
            <Text 
              style={[
                styles.chipText,
                season === item && styles.selectedChipText
              ]}
            >
              {item}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    );
  };
  
  return (
    <View style={styles.container}>
      {/* Photo preview */}
      <View style={styles.photoContainer}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={styles.photo} />
        ) : (
          <View style={styles.photoPlaceholder}>
            <Text style={styles.photoPlaceholderText}>No Photo</Text>
          </View>
        )}
      </View>
      
      <ScrollView style={styles.formContainer}>
        {/* Occasion selection */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Occasion (Optional)</Text>
          {renderOccasionChips()}
          
          <TextInput
            placeholder="Or enter custom occasion..."
            value={occasion}
            onChangeText={setOccasion}
          />
        </View>
        
        {/* Season selection */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Season (Optional)</Text>
          {renderSeasonChips()}
        </View>
        
        {/* Notes */}
        <View style={styles.formSection}>
          <Text style={styles.sectionTitle}>Additional Notes (Optional)</Text>
          <TextInput
            placeholder="Add any additional context about your outfit..."
            value={notes}
            onChangeText={setNotes}
            multiline
            style={styles.notesInput}
          />
        </View>
        
        {/* Spacer for scroll */}
        <View style={styles.spacer} />
      </ScrollView>
      
      {/* Action buttons */}
      <View style={styles.actionsContainer}>
        <Button
          text="Retake"
          variant="outline"
          onPress={onRetake}
          style={styles.actionButton}
          disabled={processing || isProcessing}
        />
        
        <Button
          text="Analyze Outfit"
          variant="primary"
          onPress={handleConfirm}
          style={styles.actionButton}
          disabled={processing || isProcessing}
          loading={processing || isProcessing}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  photoContainer: {
    height: '40%',
    width: '100%',
    backgroundColor: NEUTRAL.DARKER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photo: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  photoPlaceholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEUTRAL.DARK,
  },
  photoPlaceholderText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.LIGHTEST,
  },
  formContainer: {
    flex: 1,
    padding: 16,
  },
  formSection: {
    marginBottom: 20,
  },
  sectionTitle: {
    ...TEXT_STYLE.SUBTITLE,
    fontSize: 16,
    marginBottom: 12,
    color: NEUTRAL.DARKEST,
  },
  chipsContainer: {
    flexDirection: 'row',
    paddingBottom: 12,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: NEUTRAL.LIGHTER,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHT,
  },
  selectedChip: {
    backgroundColor: PRIMARY.MAIN,
    borderColor: PRIMARY.MAIN,
  },
  chipText: {
    ...TEXT_STYLE.BODY,
    color: NEUTRAL.DARKEST,
  },
  selectedChipText: {
    color: PRIMARY.CONTRAST,
  },
  notesInput: {
    height: 100,
  },
  spacer: {
    height: 40,
  },
  actionsContainer: {
    flexDirection: 'row',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: NEUTRAL.LIGHTER,
    backgroundColor: NEUTRAL.LIGHTEST,
  },
  actionButton: {
    flex: 1,
    marginHorizontal: 8,
  },
});

export default PhotoPreview;