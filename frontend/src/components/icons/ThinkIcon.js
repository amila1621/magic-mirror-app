import React from 'react';
import { Image } from 'react-native';

const thinkPng = require('../../assets/icons/think.png');

const ThinkIcon = ({ size = 80 }) => (
  <Image
    source={thinkPng}
    style={{ width: size, height: size }}
    resizeMode="contain"
  />
);

export default ThinkIcon;
