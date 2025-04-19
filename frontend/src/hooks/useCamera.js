// Custom hook for camera functionality in Fashion Insight App
import { useState, useEffect, useCallback } from 'react';
import { Camera } from 'expo-camera';
import { useDispatch } from 'react-redux';
import { setCameraPermission } from '../store/slices/uiSlice';
import { handleError } from '../utils/errorHandler';

/**
 * Custom hook for managing camera functionality
 * Handles permissions, image capture, and processing
 */
const useCamera = () => {
  const dispatch = useDispatch();
  
  // State
  const [hasPermission, setHasPermission] = useState(null);
  const [capturedImage, setCapturedImage] = useState(null);
  const [imageMetadata, setImageMetadata] = useState(null);
  const [cameraMode, setCameraMode] = useState('outfit'); // 'outfit' or 'item'
  const [isCameraReady, setIsCameraReady] = useState(false);
  
  // Request camera permissions
  const requestCameraPermission = useCallback(async () => {
    try {
      const { status } = await Camera.requestCameraPermissionsAsync();
      const permissionGranted = status === 'granted';
      
      setHasPermission(permissionGranted);
      dispatch(setCameraPermission(permissionGranted));
      
      return permissionGranted;
    } catch (error) {
      handleError(error, 'Camera Permission', true);
      setHasPermission(false);
      dispatch(setCameraPermission(false));
      return false;
    }
  }, [dispatch]);
  
  // Request permissions on mount
  useEffect(() => {
    requestCameraPermission();
  }, [requestCameraPermission]);
  
  // Handle successful photo capture
  const handleCaptureSuccess = useCallback((photo, metadata = {}) => {
    setCapturedImage(photo);
    setImageMetadata(metadata);
  }, []);
  
  // Clear captured image and metadata
  const clearCapturedImage = useCallback(() => {
    setCapturedImage(null);
    setImageMetadata(null);
  }, []);
  
  // Change camera mode
  const changeCameraMode = useCallback((mode) => {
    if (mode === 'outfit' || mode === 'item') {
      setCameraMode(mode);
    }
  }, []);
  
  // Mark camera as ready
  const onCameraReady = useCallback(() => {
    setIsCameraReady(true);
  }, []);
  
  return {
    hasPermission,
    capturedImage,
    imageMetadata,
    cameraMode,
    isCameraReady,
    requestCameraPermission,
    handleCaptureSuccess,
    clearCapturedImage,
    changeCameraMode,
    onCameraReady,
  };
};

export default useCamera;