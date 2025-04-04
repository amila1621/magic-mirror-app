// Card component for Fashion Insight App
import React from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TouchableOpacity,
  Image
} from 'react-native';
import { NEUTRAL, withOpacity } from '../../constants/colors';
import { TEXT_STYLE } from '../../constants/typography';

/**
 * Reusable Card component for displaying content in a contained, elevated card
 * 
 * @param {object} props - Component props
 * @param {React.ReactNode} props.children - Card content
 * @param {string} props.title - Card title
 * @param {string} props.subtitle - Card subtitle
 * @param {string|object} props.image - Image source for card header
 * @param {boolean} props.outlined - Whether to use an outlined style instead of elevated
 * @param {function} props.onPress - Function to call when card is pressed
 * @param {React.ReactNode} props.rightContent - Content to display on the right side of the header
 * @param {object} props.style - Additional styles for card container
 * @param {object} props.contentStyle - Additional styles for content area
 */
const Card = ({
  children,
  title,
  subtitle,
  image,
  outlined = false,
  onPress,
  rightContent,
  style,
  contentStyle,
  ...rest
}) => {
  // Determine if card has a header
  const hasHeader = title || subtitle || image;
  
  // Create card content
  const cardContent = (
    <View style={[styles.container, outlined ? styles.outlinedCard : styles.elevatedCard, style]} {...rest}>
      {/* Card Header */}
      {hasHeader && (
        <View style={styles.header}>
          {/* Card Image */}
          {image && (
            <View style={styles.imageContainer}>
              <Image 
                source={typeof image === 'string' ? { uri: image } : image} 
                style={styles.image}
                resizeMode="cover"
              />
            </View>
          )}
          
          {/* Card Title Area */}
          {(title || subtitle) && (
            <View style={styles.titleContainer}>
              {title && <Text style={styles.title} numberOfLines={2}>{title}</Text>}
              {subtitle && <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text>}
            </View>
          )}
          
          {/* Optional Right Content */}
          {rightContent && (
            <View style={styles.rightContent}>
              {rightContent}
            </View>
          )}
        </View>
      )}
      
      {/* Card Content */}
      <View style={[styles.content, contentStyle]}>
        {children}
      </View>
    </View>
  );
  
  // If card is touchable, wrap in TouchableOpacity
  if (onPress) {
    return (
      <TouchableOpacity 
        activeOpacity={0.7}
        onPress={onPress}
      >
        {cardContent}
      </TouchableOpacity>
    );
  }
  
  // Otherwise return the card content directly
  return cardContent;
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: NEUTRAL.LIGHTEST,
    marginVertical: 8,
  },
  elevatedCard: {
    elevation: 4,
    shadowColor: NEUTRAL.DARKEST,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  outlinedCard: {
    borderWidth: 1,
    borderColor: NEUTRAL.LIGHT,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: NEUTRAL.LIGHTER,
  },
  imageContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    marginRight: 12,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  titleContainer: {
    flex: 1,
  },
  title: {
    ...TEXT_STYLE.SUBTITLE,
    marginBottom: 4,
    color: NEUTRAL.DARKEST,
  },
  subtitle: {
    ...TEXT_STYLE.CAPTION,
    color: NEUTRAL.DARK,
  },
  rightContent: {
    marginLeft: 12,
  },
  content: {
    padding: 16,
  },
});

export default Card;