import React from 'react';
import { View } from 'react-native';

// IconProvider ensures proper SVG rendering context
const IconProvider = ({ children }) => {
  return <View style={{ flex: 1 }}>{children}</View>;
};

export default IconProvider;