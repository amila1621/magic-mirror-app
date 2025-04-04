// Validation utility functions for the Fashion Insight App

/**
 * Validates an email address format
 * Uses a comprehensive regex pattern that handles most valid email formats
 * @param {string} email - The email address to validate
 * @return {boolean} - Whether the email is valid
 */
export const isValidEmail = (email) => {
    if (!email) return false;
    
    // This regex pattern covers most valid email formats while rejecting obviously invalid ones
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email);
  };
  
  /**
   * Validates password strength based on multiple criteria
   * @param {string} password - The password to validate
   * @return {Object} - Validation result with overall validity and specific checks
   */
  export const validatePassword = (password) => {
    if (!password) {
      return { 
        isValid: false,
        message: 'Password is required',
        checks: {
          length: false,
          uppercase: false,
          lowercase: false,
          number: false
        }
      };
    }
    
    // Check various password criteria
    const checks = {
      length: password.length >= 8,
      uppercase: /[A-Z]/.test(password),
      lowercase: /[a-z]/.test(password),
      number: /[0-9]/.test(password)
    };
    
    // Determine if password meets minimum requirements
    const isValid = checks.length && (checks.uppercase || checks.lowercase) && checks.number;
    
    // Generate appropriate message
    let message = isValid ? 'Password is valid' : 'Password must be at least 8 characters and include ';
    if (!isValid) {
      const requirements = [];
      if (!checks.length) requirements.push('at least 8 characters');
      if (!checks.uppercase && !checks.lowercase) requirements.push('letters');
      if (!checks.number) requirements.push('a number');
      message += requirements.join(', ');
    }
    
    return { isValid, message, checks };
  };
  
  /**
   * Validates a name field (non-empty and proper format)
   * @param {string} name - The name to validate
   * @return {boolean} - Whether the name is valid
   */
  export const isValidName = (name) => {
    if (!name || name.trim().length < 2) return false;
    
    // Check for a reasonable name format (allows for names with spaces, hyphens, and apostrophes)
    const nameRegex = /^[a-zA-Z\s'-]+$/;
    return nameRegex.test(name);
  };
  
  /**
   * Validates a URL string
   * @param {string} url - The URL to validate
   * @return {boolean} - Whether the URL is valid
   */
  export const isValidUrl = (url) => {
    if (!url) return false;
    
    try {
      // Using the built-in URL constructor for validation
      new URL(url);
      return true;
    } catch {
      return false;
    }
  };
  
  /**
   * Validates whether an image file meets the app requirements
   * @param {Object} imageFile - The image file object
   * @param {number} maxSize - Maximum file size in bytes
   * @param {Array} allowedTypes - Array of allowed MIME types
   * @return {Object} - Validation result with validity and message
   */
  export const validateImageFile = (imageFile, maxSize = 5 * 1024 * 1024, allowedTypes = ['image/jpeg', 'image/png']) => {
    if (!imageFile) {
      return { isValid: false, message: 'No image file provided' };
    }
    
    // Check file size
    if (imageFile.size > maxSize) {
      return { 
        isValid: false, 
        message: `Image is too large. Maximum size is ${Math.floor(maxSize / (1024 * 1024))}MB` 
      };
    }
    
    // Check file type
    if (!allowedTypes.includes(imageFile.type)) {
      return { 
        isValid: false, 
        message: `Invalid file type. Allowed types: ${allowedTypes.map(type => type.split('/')[1]).join(', ')}` 
      };
    }
    
    return { isValid: true, message: 'Image is valid' };
  };
  
  /**
   * Validates a subscription plan ID
   * @param {string} planId - The subscription plan ID to validate
   * @param {Array} validPlans - Array of valid plan IDs
   * @return {boolean} - Whether the plan ID is valid
   */
  export const isValidSubscriptionPlan = (planId, validPlans = ['free_tier', 'premium_monthly']) => {
    return validPlans.includes(planId);
  };
  
  export default {
    isValidEmail,
    validatePassword,
    isValidName,
    isValidUrl,
    validateImageFile,
    isValidSubscriptionPlan
  };