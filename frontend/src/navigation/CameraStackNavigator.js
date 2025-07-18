import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CameraScreen from '../screens/camera/CameraScreen';
import PhotoPreviewScreen from '../screens/camera/PhotoPreviewScreen';

const CameraStack = createNativeStackNavigator();

const CameraStackNavigator = () => {
  return (
    <CameraStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <CameraStack.Screen name="CameraCapture" component={CameraScreen} />
      <CameraStack.Screen name="PhotoPreview" component={PhotoPreviewScreen} />
    </CameraStack.Navigator>
  );
};

export default CameraStackNavigator;