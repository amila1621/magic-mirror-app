import React from 'react';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../constants/colors';

// Default icon size and colors
const DEFAULT_SIZE = 24;
const DEFAULT_COLOR = COLORS.text.primary;

// ─── Navigation Icons ─────────────────────────────────────────────────────────

// mdi:home-variant-outline
export const HomeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="home-variant-outline" size={size} color={color} {...props} />
);

// mdi:camera-outline
export const CameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="camera-outline" size={size} color={color} {...props} />
);

// mdi:chart-line
export const InsightsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="chart-line" size={size} color={color} {...props} />
);

// mdi:account-circle-outline
export const ProfileIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="account-circle-outline" size={size} color={color} {...props} />
);

// ─── Action Icons ─────────────────────────────────────────────────────────────

// mdi:arrow-left
export const BackIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="arrow-left" size={size} color={color} {...props} />
);

// mdi:arrow-right
export const ArrowRightIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="arrow-right" size={size} color={color} {...props} />
);

// mdi:plus
export const AddIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="plus" size={size} color={color} {...props} />
);

// mdi:check
export const CheckIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="check" size={size} color={color} {...props} />
);

// mdi:close
export const CloseIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="close" size={size} color={color} {...props} />
);

// mdi:dots-horizontal
export const MoreIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="dots-horizontal" size={size} color={color} {...props} />
);

// ─── Form / Auth Icons ────────────────────────────────────────────────────────

// mdi:eye-outline
export const EyeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="eye-outline" size={size} color={color} {...props} />
);

// mdi:eye-off-outline
export const EyeSlashIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="eye-off-outline" size={size} color={color} {...props} />
);

// ─── Profile Icons ────────────────────────────────────────────────────────────

// mdi:logout
export const LogoutIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="logout" size={size} color={color} {...props} />
);

// mdi:history
export const HistoryIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="history" size={size} color={color} {...props} />
);

// mdi:image-multiple-outline
export const LookbookIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="image-multiple-outline" size={size} color={color} {...props} />
);

// mdi:cog-outline
export const SettingsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="cog-outline" size={size} color={color} {...props} />
);

// mdi:card-account-details-outline
export const IDIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="card-account-details-outline" size={size} color={color} {...props} />
);

// ─── Social / Insight Icons ───────────────────────────────────────────────────

// mdi:heart / mdi:heart-outline
export const HeartIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, filled = false, ...props }) => (
  <MaterialCommunityIcons name={filled ? 'heart' : 'heart-outline'} size={size} color={color} {...props} />
);

// mdi:share-variant-outline
export const ShareIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="share-variant-outline" size={size} color={color} {...props} />
);

// mdi:star / mdi:star-outline
export const StarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, filled = false, ...props }) => (
  <MaterialCommunityIcons name={filled ? 'star' : 'star-outline'} size={size} color={color} {...props} />
);

// ─── Fashion / Style Icons ────────────────────────────────────────────────────

// mdi:tag-outline
export const StyleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="tag-outline" size={size} color={color} {...props} />
);

// mdi:shopping-outline
export const ShoppingIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="shopping-outline" size={size} color={color} {...props} />
);

// Alias kept for backward compatibility with WardrobeSuggestions.js
export const ShoppingBagIcon = ShoppingIcon;

// mdi:camera-flip-outline
export const FlipCameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="camera-flip-outline" size={size} color={color} {...props} />
);

// mdi:palette-outline
export const ColorLensIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="palette-outline" size={size} color={color} {...props} />
);

// mdi:trending-up
export const TrendingUpIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="trending-up" size={size} color={color} {...props} />
);

// mdi:hanger
export const WardrobeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="hanger" size={size} color={color} {...props} />
);

// ─── Wardrobe / List Icons ────────────────────────────────────────────────────

// mdi:view-grid-outline
export const GridIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="view-grid-outline" size={size} color={color} {...props} />
);

// mdi:view-list-outline
export const ListIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="view-list-outline" size={size} color={color} {...props} />
);

// mdi:delete-outline
export const DeleteIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="delete-outline" size={size} color={color} {...props} />
);

// mdi:tune
export const FilterIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="tune" size={size} color={color} {...props} />
);

// mdi:calendar-outline
export const CalendarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="calendar-outline" size={size} color={color} {...props} />
);

// ─── Chat Icons ───────────────────────────────────────────────────────────────

// mdi:message-outline
export const ChatIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="message-outline" size={size} color={color} {...props} />
);

// mdi:send-outline  (was missing — fixes ChatModal.js)
export const SendIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="send-outline" size={size} color={color} {...props} />
);

// mdi:message-processing-outline  (was missing — fixes ChatModal.js)
export const MessageCircleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="message-processing-outline" size={size} color={color} {...props} />
);

// ─── Gender Icons ─────────────────────────────────────────────────────────────

// mdi:gender-male
export const MaleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="gender-male" size={size} color={color} {...props} />
);

// mdi:gender-female
export const FemaleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="gender-female" size={size} color={color} {...props} />
);

// mdi:account-multiple-outline
export const GenderIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="account-multiple-outline" size={size} color={color} {...props} />
);

// mdi:shield-check-outline
export const PrivacyIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="shield-check-outline" size={size} color={color} {...props} />
);

// ─── Analysis Icons ───────────────────────────────────────────────────────────

// mdi:auto-awesome
export const SparkleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="shimmer" size={size} color={color} {...props} />
);

// mdi:target
export const TargetIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="target" size={size} color={color} {...props} />
);

// mdi:human
export const FullBodyIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <MaterialCommunityIcons name="human" size={size} color={color} {...props} />
);
