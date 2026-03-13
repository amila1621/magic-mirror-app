import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import { COLORS } from '../constants/colors';

// Default icon size and colors
const DEFAULT_SIZE = 24;
const DEFAULT_COLOR = COLORS.text.primary;

// Navigation Icons
export const HomeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="home" size={size} color={color} {...props} />
);

export const CameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="camera-alt" size={size} color={color} {...props} />
);

export const InsightsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="insights" size={size} color={color} {...props} />
);

export const ProfileIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="person" size={size} color={color} {...props} />
);

// Action Icons
export const BackIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="arrow-back" size={size} color={color} {...props} />
);

export const ArrowRightIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="arrow-forward" size={size} color={color} {...props} />
);

export const AddIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="add" size={size} color={color} {...props} />
);

export const CheckIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="check" size={size} color={color} {...props} />
);

// Form Icons
export const EyeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="visibility" size={size} color={color} {...props} />
);

export const EyeSlashIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="visibility-off" size={size} color={color} {...props} />
);

// Profile related Icons
export const LogoutIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="logout" size={size} color={color} {...props} />
);

export const HistoryIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="history" size={size} color={color} {...props} />
);

export const LookbookIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="collections" size={size} color={color} {...props} />
);

export const SettingsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="settings" size={size} color={color} {...props} />
);

export const IDIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="badge" size={size} color={color} {...props} />
);

// Insight Screen Icons
export const HeartIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, filled = false, ...props }) => (
  <MaterialIcons name={filled ? "favorite" : "favorite-border"} size={size} color={color} {...props} />
);

export const ShareIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="share" size={size} color={color} {...props} />
);

export const StarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="star" size={size} color={color} {...props} />
);

// Style Icons
export const StyleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="style" size={size} color={color} {...props} />
);

// Others
export const ShoppingIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="shopping-bag" size={size} color={color} {...props} />
);

export const FlipCameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="flip-camera-android" size={size} color={color} {...props} />
);

export const ColorLensIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="color-lens" size={size} color={color} {...props} />
);

export const TrendingUpIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="trending-up" size={size} color={color} {...props} />
);

export const MoreIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="more-horiz" size={size} color={color} {...props} />
);

// Add missing icons used in HistoryScreen
export const FilterIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="filter-list" size={size} color={color} {...props} />
);

export const CalendarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="calendar-today" size={size} color={color} {...props} />
);

export const ChatIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="chat" size={size} color={color} {...props} />
);

// Gender Icons
export const MaleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="man" size={size} color={color} {...props} />
);

export const FemaleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="woman" size={size} color={color} {...props} />
);

export const GenderIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="people" size={size} color={color} {...props} />
);

export const PrivacyIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="privacy-tip" size={size} color={color} {...props} />
);

// Analysis Icons
export const SparkleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="auto-awesome" size={size} color={color} {...props} />
);

export const TargetIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="gps-fixed" size={size} color={color} {...props} />
);

export const FullBodyIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="accessibility" size={size} color={color} {...props} />
);

// Wardrobe Icons
export const WardrobeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="checkroom" size={size} color={color} {...props} />
);

export const GridIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="grid-view" size={size} color={color} {...props} />
);

export const ListIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="list" size={size} color={color} {...props} />
);

export const DeleteIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="delete" size={size} color={color} {...props} />
);

export const CloseIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialIcons name="close" size={size} color={color} {...props} />
);