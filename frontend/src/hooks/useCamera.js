
import { useState } from 'react';
import * as ImageManipulator from 'expo-image-manipulator';

export const useCamera = () => {
  const [isCapturing, setIsCapturing] = useState(false);
  const [capturedImage, setCapturedImage] = useState(null);

  const takePicture = async (cameraRef) => {
    setIsCapturing(true);
    
    try {
      // Take the picture
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        skipProcessing: false,
      });
      
      // Ensure the image is correctly oriented (handling device rotation)
      const manipResult = await ImageManipulator.manipulateAsync(
        photo.uri,
        [{ rotate: 0 }], // Just ensures the image is processed
        { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG }
      );
      
      setCapturedImage(manipResult);
      setIsCapturing(false);
      return manipResult;
    } catch (error) {
      console.error('Error taking picture:', error);
      setIsCapturing(false);
      throw error;
    }
  };
  
  const resetCamera = () => {
    setCapturedImage(null);
  };

  return {
    capturedImage,
    isCapturing,
    takePicture,
    resetCamera,
  };
};

export default useCamera;