// src/hooks/useOutfits.js
import { useState, useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Alert } from 'react-native';
import { outfitApi } from '../api/outfitApi';
import { 
  fetchOutfitsStart, 
  fetchOutfitsSuccess, 
  fetchOutfitsFailure,
  setCurrentOutfit
} from '../store/slices/outfitSlice';
import { errorHandler } from '../utils/errorHandler';

export const useOutfits = () => {
  const dispatch = useDispatch();
  const { 
    outfits, 
    loading, 
    error, 
    currentOutfit 
  } = useSelector(state => state.outfit);
  
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    hasMore: true
  });
  
  // Fetch all outfits with optional pagination
  const fetchOutfits = useCallback(async (refresh = false) => {
    try {
      // Reset pagination if refreshing
      if (refresh) {
        setPagination({
          page: 1,
          limit: 10,
          hasMore: true
        });
      }
      
      // Don't fetch if loading or no more pages (unless refreshing)
      if ((loading || !pagination.hasMore) && !refresh) {
        return;
      }
      
      dispatch(fetchOutfitsStart());
      
      const { page, limit } = refresh ? { page: 1, limit: 10 } : pagination;
      const response = await outfitApi.getOutfitHistory(page, limit);
      
      const { data, meta } = response;
      
      // Update pagination based on response metadata
      setPagination({
        page: page + 1,
        limit,
        hasMore: data.length >= limit && meta?.total > page * limit
      });
      
      // Update state based on whether this is a refresh or pagination
      if (refresh) {
        dispatch(fetchOutfitsSuccess(data));
      } else {
        dispatch(fetchOutfitsSuccess([...outfits, ...data]));
      }
    } catch (err) {
      const errorMessage = errorHandler(err);
      dispatch(fetchOutfitsFailure(errorMessage));
    }
  }, [dispatch, loading, outfits, pagination]);
  
  // Fetch a single outfit by ID
  const fetchOutfitById = useCallback(async (outfitId) => {
    try {
      dispatch(fetchOutfitsStart());
      
      const response = await outfitApi.getOutfitById(outfitId);
      dispatch(setCurrentOutfit(response.data));
      
      return response.data;
    } catch (err) {
      const errorMessage = errorHandler(err);
      dispatch(fetchOutfitsFailure(errorMessage));
      return null;
    }
  }, [dispatch]);
  
  // Upload and analyze a new outfit
  const analyzeOutfit = useCallback(async (imageUri, occasion) => {
    try {
      dispatch(fetchOutfitsStart());
      
      // Prepare the image and metadata for upload
      const response = await outfitApi.analyzeOutfit(imageUri, occasion);
      
      // Add the new outfit to the state
      dispatch(fetchOutfitsSuccess([response.data, ...outfits]));
      dispatch(setCurrentOutfit(response.data));
      
      return response.data;
    } catch (err) {
      const errorMessage = errorHandler(err);
      dispatch(fetchOutfitsFailure(errorMessage));
      Alert.alert('Error', 'Failed to analyze outfit. Please try again.');
      return null;
    }
  }, [dispatch, outfits]);
  
  // Clean up function for component unmounting
  useEffect(() => {
    return () => {
      // Optional: Reset current outfit when component unmounts
      dispatch(setCurrentOutfit(null));
    };
  }, [dispatch]);
  
  return {
    outfits,
    currentOutfit,
    loading,
    error,
    fetchOutfits,
    fetchOutfitById,
    analyzeOutfit,
    hasMore: pagination.hasMore,
    refreshOutfits: () => fetchOutfits(true)
  };
};

export default useOutfits;