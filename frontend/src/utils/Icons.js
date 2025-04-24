import React from 'react';
import { COLORS } from '../constants/colors';
import {
  House,
  Camera,
  ChartPieSlice,
  User,
  SignOut,
  CaretLeft,
  Eye,
  EyeSlash,
  Check,
  DotsThree,
  ShoppingBag,
  Sparkle,
  Plus,
  ArrowRight,
  Heart,
  ShareNetwork,
  Star,
  Tray,
  IdentificationBadge,
  Gear,
  ClockCounterClockwise
} from 'phosphor-react-native';

// Default icon size and colors
const DEFAULT_SIZE = 24;
const DEFAULT_COLOR = COLORS.text.primary;

// TabBar Icons
export const HomeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <House size={size} color={color} weight="duotone" {...props} />
);

export const CameraIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Camera size={size} color={color} weight="duotone" {...props} />
);

export const InsightsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <ChartPieSlice size={size} color={color} weight="duotone" {...props} />
);

export const ProfileIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <User size={size} color={color} weight="duotone" {...props} />
);

// Navigation Icons
export const BackIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <CaretLeft size={size} color={color} weight="bold" {...props} />
);

export const CheckIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Check size={size} color={color} weight="bold" {...props} />
);

export const MoreIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <DotsThree size={size} color={color} weight="bold" {...props} />
);

// Auth Icons
export const EyeIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Eye size={size} color={color} {...props} />
);

export const EyeSlashIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <EyeSlash size={size} color={color} {...props} />
);

// Home Screen Icons
export const LookbookIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <ShoppingBag size={size} color={color} weight="duotone" {...props} />
);

export const StyleIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Sparkle size={size} color={color} weight="duotone" {...props} />
);

export const AddIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Plus size={size} color={color} weight="bold" {...props} />
);

export const ArrowRightIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <ArrowRight size={size} color={color} weight="bold" {...props} />
);

// Insight Screen Icons
export const HeartIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Heart size={size} color={color} weight="duotone" {...props} />
);

export const ShareIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <ShareNetwork size={size} color={color} weight="duotone" {...props} />
);

export const StarIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Star size={size} color={color} weight="fill" {...props} />
);

// Profile Screen Icons
export const TrayIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Tray size={size} color={color} weight="duotone" {...props} />
);

export const IDIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <IdentificationBadge size={size} color={color} weight="duotone" {...props} />
);

export const SettingsIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <Gear size={size} color={color} weight="duotone" {...props} />
);

export const HistoryIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <ClockCounterClockwise size={size} color={color} weight="duotone" {...props} />
);

export const LogoutIcon = ({ size = DEFAULT_SIZE, color = DEFAULT_COLOR, ...props }) => (
  <SignOut size={size} color={color} weight="bold" {...props} />
);