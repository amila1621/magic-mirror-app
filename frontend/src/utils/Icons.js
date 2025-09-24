import React from 'react';
import { COLORS } from '../constants/colors';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Ionicons from 'react-native-vector-icons/Ionicons';
import FontAwesome from 'react-native-vector-icons/FontAwesome';
import Feather from 'react-native-vector-icons/Feather';

// Default icon size and colors
const DEFAULT_SIZE = 24;
const DEFAULT_COLOR = COLORS.text.primary;

// TabBar Icons
export const HomeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="home" size={size} color={color} {...props} />
);

export const CameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="camera" size={size} color={color} {...props} />
);

export const InsightsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="pie-chart" size={size} color={color} {...props} />
);

export const ProfileIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="person" size={size} color={color} {...props} />
);

// Navigation Icons
export const BackIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="arrow-back" size={size} color={color} {...props} />
);

export const CheckIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="checkmark" size={size} color={color} {...props} />
);

export const MoreIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="ellipsis-horizontal" size={size} color={color} {...props} />
);

// Media Icons
export const ImageIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="images" size={size} color={color} {...props} />
);

// Auth Icons
export const EyeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="eye" size={size} color={color} {...props} />
);

export const EyeSlashIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="eye-off" size={size} color={color} {...props} />
);

// Home Screen Icons
export const LookbookIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Feather name="shopping-bag" size={size} color={color} {...props} />
);

export const StyleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="sparkles" size={size} color={color} {...props} />
);

export const AddIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="add" size={size} color={color} {...props} />
);

export const ArrowRightIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="arrow-forward" size={size} color={color} {...props} />
);

// Insight Screen Icons
export const HeartIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="heart" size={size} color={color} {...props} />
);

export const ShareIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="share-social" size={size} color={color} {...props} />
);

export const StarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="star" size={size} color={color} {...props} />
);

// Profile Screen Icons
export const TrayIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="file-tray" size={size} color={color} {...props} />
);

export const IDIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="id-card" size={size} color={color} {...props} />
);

export const SettingsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="settings" size={size} color={color} {...props} />
);

export const HistoryIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="time" size={size} color={color} {...props} />
);

export const LogoutIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="log-out" size={size} color={color} {...props} />
);

export const ShieldIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="shield-checkmark" size={size} color={color} {...props} />
);

// History Screen Icons
export const FilterIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="filter" size={size} color={color} {...props} />
);

export const CalendarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="calendar" size={size} color={color} {...props} />
);

export const DeleteIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Ionicons name="trash" size={size} color={color} {...props} />
);