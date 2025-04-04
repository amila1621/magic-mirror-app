// Formatting utility functions for the Fashion Insight App

/**
 * Formats a currency amount
 * @param {number} amount - The amount to format
 * @param {string} currencyCode - The currency code (default: USD)
 * @param {string} locale - The locale to use for formatting (default: en-US)
 * @return {string} - Formatted currency string
 */
export const formatCurrency = (amount, currencyCode = 'USD', locale = 'en-US') => {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  };
  
  /**
   * Formats a date to a readable string
   * @param {Date|string|number} date - The date to format (Date object, ISO string, or timestamp)
   * @param {Object} options - Intl.DateTimeFormat options
   * @param {string} locale - The locale to use for formatting (default: en-US)
   * @return {string} - Formatted date string
   */
  export const formatDate = (date, options = {}, locale = 'en-US') => {
    // Default options for date formatting
    const defaultOptions = {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...options
    };
    
    // Convert to Date object if it's not already
    const dateObj = date instanceof Date ? date : new Date(date);
    
    // Check if date is valid before formatting
    if (isNaN(dateObj.getTime())) {
      return 'Invalid date';
    }
    
    return new Intl.DateTimeFormat(locale, defaultOptions).format(dateObj);
  };
  
  /**
   * Formats a relative time (e.g., "2 hours ago")
   * @param {Date|string|number} date - The date to format relative to now
   * @param {string} locale - The locale to use for formatting (default: en-US)
   * @return {string} - Formatted relative time string
   */
  export const formatRelativeTime = (date, locale = 'en-US') => {
    const dateObj = date instanceof Date ? date : new Date(date);
    
    // Check if date is valid
    if (isNaN(dateObj.getTime())) {
      return 'Invalid date';
    }
    
    const now = new Date();
    const diffMs = now - dateObj;
    const diffSecs = Math.round(diffMs / 1000);
    const diffMins = Math.round(diffSecs / 60);
    const diffHours = Math.round(diffMins / 60);
    const diffDays = Math.round(diffHours / 24);
    
    // Format based on how long ago it was
    if (diffSecs < 60) {
      return 'just now';
    } else if (diffMins < 60) {
      return `${diffMins} ${diffMins === 1 ? 'minute' : 'minutes'} ago`;
    } else if (diffHours < 24) {
      return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;
    } else if (diffDays < 7) {
      return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
    } else {
      // If more than a week, fall back to standard date format
      return formatDate(dateObj, { weekday: undefined }, locale);
    }
  };
  
  /**
   * Formats a percentage value
   * @param {number} value - The value to format as percentage (0-1)
   * @param {number} decimals - Number of decimal places (default: 0)
   * @return {string} - Formatted percentage string
   */
  export const formatPercentage = (value, decimals = 0) => {
    // Ensure value is between 0-1
    const normalizedValue = Math.max(0, Math.min(1, value));
    
    // Convert to percentage and format
    const percentage = normalizedValue * 100;
    return `${percentage.toFixed(decimals)}%`;
  };
  
  /**
   * Formats a file size in bytes to a human-readable string
   * @param {number} bytes - The file size in bytes
   * @param {number} decimals - Number of decimal places (default: 1)
   * @return {string} - Formatted file size string
   */
  export const formatFileSize = (bytes, decimals = 1) => {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
  };
  
  /**
   * Formats a color name for display
   * @param {string} colorName - Raw color name
   * @return {string} - Formatted color name with proper capitalization
   */
  export const formatColorName = (colorName) => {
    if (!colorName) return '';
    
    // Handle multi-word color names (e.g., "navy blue")
    return colorName
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');
  };
  
  /**
   * Formats a phone number for display
   * @param {string} phoneNumber - The raw phone number
   * @param {string} format - The desired format (default: '(XXX) XXX-XXXX')
   * @return {string} - Formatted phone number
   */
  export const formatPhoneNumber = (phoneNumber, format = '(XXX) XXX-XXXX') => {
    if (!phoneNumber) return '';
    
    // Remove all non-digit characters
    const digits = phoneNumber.replace(/\D/g, '');
    
    // Apply the specified format
    let formatted = format;
    let digitIndex = 0;
    
    for (let i = 0; i < formatted.length && digitIndex < digits.length; i++) {
      if (formatted.charAt(i) === 'X') {
        formatted = formatted.substring(0, i) + digits.charAt(digitIndex++) + formatted.substring(i + 1);
      }
    }
    
    // Replace any remaining 'X' with empty string
    formatted = formatted.replace(/X/g, '');
    
    return formatted;
  };
  
  export default {
    formatCurrency,
    formatDate,
    formatRelativeTime,
    formatPercentage,
    formatFileSize,
    formatColorName,
    formatPhoneNumber
  };