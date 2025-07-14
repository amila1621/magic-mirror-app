/**
 * Input validation and sanitization utilities for the Fashion Insight App
 * Provides client-side validation and sanitization for user inputs
 */

// Regular expressions for validation
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
const NAME_REGEX = /^[a-zA-Z\s'-]{2,50}$/;
const PHONE_REGEX = /^[+]?[\d\s\-\(\)]{10,15}$/;

/**
 * Sanitize string input by removing potentially harmful characters
 * @param {string} input - The input to sanitize
 * @returns {string} - Sanitized input
 */
export const sanitizeString = (input) => {
  if (typeof input !== 'string') return '';
  
  return input
    .trim()
    .replace(/[<>]/g, '') // Remove angle brackets
    .replace(/javascript:/gi, '') // Remove javascript: protocol
    .replace(/on\w+=/gi, '') // Remove event handlers
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;');
};

/**
 * Validate email address
 * @param {string} email - Email to validate
 * @returns {Object} - Validation result with isValid and message
 */
export const validateEmail = (email) => {
  const sanitized = sanitizeString(email);
  
  if (!sanitized) {
    return { isValid: false, message: 'Email is required' };
  }
  
  if (!EMAIL_REGEX.test(sanitized)) {
    return { isValid: false, message: 'Please enter a valid email address' };
  }
  
  if (sanitized.length > 254) {
    return { isValid: false, message: 'Email address is too long' };
  }
  
  return { isValid: true, message: '', value: sanitized };
};

/**
 * Validate password
 * @param {string} password - Password to validate
 * @returns {Object} - Validation result with isValid and message
 */
export const validatePassword = (password) => {
  if (!password) {
    return { isValid: false, message: 'Password is required' };
  }
  
  if (password.length < 8) {
    return { isValid: false, message: 'Password must be at least 8 characters long' };
  }
  
  if (password.length > 128) {
    return { isValid: false, message: 'Password is too long' };
  }
  
  if (!PASSWORD_REGEX.test(password)) {
    return { 
      isValid: false, 
      message: 'Password must contain at least one uppercase letter, one lowercase letter, and one number' 
    };
  }
  
  return { isValid: true, message: '', value: password };
};

/**
 * Validate name (first name, last name, etc.)
 * @param {string} name - Name to validate
 * @returns {Object} - Validation result with isValid and message
 */
export const validateName = (name) => {
  const sanitized = sanitizeString(name);
  
  if (!sanitized) {
    return { isValid: false, message: 'Name is required' };
  }
  
  if (sanitized.length < 2) {
    return { isValid: false, message: 'Name must be at least 2 characters long' };
  }
  
  if (sanitized.length > 50) {
    return { isValid: false, message: 'Name is too long' };
  }
  
  if (!NAME_REGEX.test(sanitized)) {
    return { isValid: false, message: 'Name can only contain letters, spaces, hyphens, and apostrophes' };
  }
  
  return { isValid: true, message: '', value: sanitized };
};

/**
 * Validate phone number
 * @param {string} phone - Phone number to validate
 * @returns {Object} - Validation result with isValid and message
 */
export const validatePhone = (phone) => {
  const sanitized = sanitizeString(phone);
  
  if (!sanitized) {
    return { isValid: false, message: 'Phone number is required' };
  }
  
  if (!PHONE_REGEX.test(sanitized)) {
    return { isValid: false, message: 'Please enter a valid phone number' };
  }
  
  return { isValid: true, message: '', value: sanitized };
};

/**
 * Validate text input (messages, comments, etc.)
 * @param {string} text - Text to validate
 * @param {number} minLength - Minimum length (default: 1)
 * @param {number} maxLength - Maximum length (default: 1000)
 * @returns {Object} - Validation result with isValid and message
 */
export const validateText = (text, minLength = 1, maxLength = 1000) => {
  const sanitized = sanitizeString(text);
  
  if (!sanitized && minLength > 0) {
    return { isValid: false, message: 'This field is required' };
  }
  
  if (sanitized.length < minLength) {
    return { isValid: false, message: `Must be at least ${minLength} characters long` };
  }
  
  if (sanitized.length > maxLength) {
    return { isValid: false, message: `Must be less than ${maxLength} characters long` };
  }
  
  return { isValid: true, message: '', value: sanitized };
};

/**
 * Validate URL
 * @param {string} url - URL to validate
 * @returns {Object} - Validation result with isValid and message
 */
export const validateUrl = (url) => {
  const sanitized = sanitizeString(url);
  
  if (!sanitized) {
    return { isValid: false, message: 'URL is required' };
  }
  
  try {
    new URL(sanitized);
    return { isValid: true, message: '', value: sanitized };
  } catch (error) {
    return { isValid: false, message: 'Please enter a valid URL' };
  }
};

/**
 * Validate that passwords match
 * @param {string} password - Original password
 * @param {string} confirmPassword - Confirmation password
 * @returns {Object} - Validation result with isValid and message
 */
export const validatePasswordMatch = (password, confirmPassword) => {
  if (!confirmPassword) {
    return { isValid: false, message: 'Please confirm your password' };
  }
  
  if (password !== confirmPassword) {
    return { isValid: false, message: 'Passwords do not match' };
  }
  
  return { isValid: true, message: '' };
};

/**
 * Validate form data against a schema
 * @param {Object} formData - Form data to validate
 * @param {Object} schema - Validation schema
 * @returns {Object} - Validation result with errors and isValid
 */
export const validateForm = (formData, schema) => {
  const errors = {};
  let isValid = true;
  
  for (const [field, rules] of Object.entries(schema)) {
    const value = formData[field];
    
    // Check if field is required
    if (rules.required && (!value || value.trim() === '')) {
      errors[field] = rules.requiredMessage || `${field} is required`;
      isValid = false;
      continue;
    }
    
    // Skip validation if field is empty and not required
    if (!value || value.trim() === '') {
      continue;
    }
    
    // Apply validation function
    if (rules.validate) {
      const result = rules.validate(value);
      if (!result.isValid) {
        errors[field] = result.message;
        isValid = false;
      }
    }
    
    // Apply custom validation
    if (rules.custom) {
      const result = rules.custom(value, formData);
      if (!result.isValid) {
        errors[field] = result.message;
        isValid = false;
      }
    }
  }
  
  return { isValid, errors };
};

/**
 * Common validation schemas
 */
export const schemas = {
  login: {
    email: {
      required: true,
      validate: validateEmail,
      requiredMessage: 'Email is required'
    },
    password: {
      required: true,
      validate: (value) => {
        if (!value) return { isValid: false, message: 'Password is required' };
        if (value.length < 6) return { isValid: false, message: 'Password must be at least 6 characters long' };
        return { isValid: true, message: '' };
      },
      requiredMessage: 'Password is required'
    }
  },
  
  register: {
    name: {
      required: true,
      validate: validateName,
      requiredMessage: 'Name is required'
    },
    email: {
      required: true,
      validate: validateEmail,
      requiredMessage: 'Email is required'
    },
    password: {
      required: true,
      validate: validatePassword,
      requiredMessage: 'Password is required'
    },
    confirmPassword: {
      required: true,
      custom: (value, formData) => validatePasswordMatch(formData.password, value),
      requiredMessage: 'Please confirm your password'
    }
  },
  
  profile: {
    name: {
      required: true,
      validate: validateName,
      requiredMessage: 'Name is required'
    },
    email: {
      required: true,
      validate: validateEmail,
      requiredMessage: 'Email is required'
    },
    phone: {
      required: false,
      validate: validatePhone
    }
  },
  
  message: {
    content: {
      required: true,
      validate: (value) => validateText(value, 1, 1000),
      requiredMessage: 'Message is required'
    }
  }
};

/**
 * Sanitize form data
 * @param {Object} formData - Form data to sanitize
 * @returns {Object} - Sanitized form data
 */
export const sanitizeFormData = (formData) => {
  const sanitized = {};
  
  for (const [key, value] of Object.entries(formData)) {
    if (typeof value === 'string') {
      sanitized[key] = sanitizeString(value);
    } else {
      sanitized[key] = value;
    }
  }
  
  return sanitized;
};