import { useState, useCallback } from 'react';
import { validateForm, sanitizeFormData } from '../utils/inputValidation';

/**
 * Custom hook for form validation
 * @param {Object} initialValues - Initial form values
 * @param {Object} schema - Validation schema
 * @returns {Object} - Form state and handlers
 */
export const useFormValidation = (initialValues = {}, schema = {}) => {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * Update form value
   * @param {string} field - Field name
   * @param {any} value - Field value
   */
  const setValue = useCallback((field, value) => {
    setValues(prev => ({
      ...prev,
      [field]: value
    }));

    // Clear error when user starts typing
    if (errors[field]) {
      setErrors(prev => ({
        ...prev,
        [field]: ''
      }));
    }
  }, [errors]);

  /**
   * Update multiple form values
   * @param {Object} newValues - New values to set
   */
  const setValues = useCallback((newValues) => {
    setValues(prev => ({
      ...prev,
      ...newValues
    }));
  }, []);

  /**
   * Mark field as touched
   * @param {string} field - Field name
   */
  const setTouched = useCallback((field) => {
    setTouched(prev => ({
      ...prev,
      [field]: true
    }));
  }, []);

  /**
   * Validate a single field
   * @param {string} field - Field name
   * @returns {boolean} - Is field valid
   */
  const validateField = useCallback((field) => {
    const fieldSchema = schema[field];
    if (!fieldSchema) return true;

    const fieldValue = values[field];
    let isValid = true;
    let errorMessage = '';

    // Check if field is required
    if (fieldSchema.required && (!fieldValue || fieldValue.trim() === '')) {
      isValid = false;
      errorMessage = fieldSchema.requiredMessage || `${field} is required`;
    }
    // Apply validation function if field has value
    else if (fieldValue && fieldSchema.validate) {
      const result = fieldSchema.validate(fieldValue);
      if (!result.isValid) {
        isValid = false;
        errorMessage = result.message;
      }
    }
    // Apply custom validation
    else if (fieldValue && fieldSchema.custom) {
      const result = fieldSchema.custom(fieldValue, values);
      if (!result.isValid) {
        isValid = false;
        errorMessage = result.message;
      }
    }

    setErrors(prev => ({
      ...prev,
      [field]: errorMessage
    }));

    return isValid;
  }, [values, schema]);

  /**
   * Validate entire form
   * @returns {boolean} - Is form valid
   */
  const validateForm = useCallback(() => {
    const result = validateForm(values, schema);
    setErrors(result.errors);
    return result.isValid;
  }, [values, schema]);

  /**
   * Handle form submission
   * @param {Function} onSubmit - Submit handler
   * @returns {Promise} - Submit promise
   */
  const handleSubmit = useCallback(async (onSubmit) => {
    setIsSubmitting(true);

    try {
      // Mark all fields as touched
      const allTouched = {};
      Object.keys(schema).forEach(field => {
        allTouched[field] = true;
      });
      setTouched(allTouched);

      // Validate form
      const isValid = validateForm();
      if (!isValid) {
        setIsSubmitting(false);
        return { success: false, errors };
      }

      // Sanitize form data
      const sanitizedData = sanitizeFormData(values);

      // Submit form
      const result = await onSubmit(sanitizedData);
      
      setIsSubmitting(false);
      return result;
    } catch (error) {
      setIsSubmitting(false);
      throw error;
    }
  }, [values, schema, errors, validateForm]);

  /**
   * Reset form to initial values
   */
  const reset = useCallback(() => {
    setValues(initialValues);
    setErrors({});
    setTouched({});
    setIsSubmitting(false);
  }, [initialValues]);

  /**
   * Get field props for form inputs
   * @param {string} field - Field name
   * @returns {Object} - Field props
   */
  const getFieldProps = useCallback((field) => ({
    value: values[field] || '',
    onChangeText: (value) => setValue(field, value),
    onBlur: () => {
      setTouched(field);
      validateField(field);
    },
    error: touched[field] && errors[field],
  }), [values, errors, touched, setValue, validateField]);

  /**
   * Check if field has error
   * @param {string} field - Field name
   * @returns {boolean} - Has error
   */
  const hasError = useCallback((field) => {
    return Boolean(touched[field] && errors[field]);
  }, [touched, errors]);

  /**
   * Get error message for field
   * @param {string} field - Field name
   * @returns {string} - Error message
   */
  const getError = useCallback((field) => {
    return touched[field] ? errors[field] : '';
  }, [touched, errors]);

  /**
   * Check if form is valid
   * @returns {boolean} - Is form valid
   */
  const isValid = useCallback(() => {
    return Object.keys(errors).length === 0 && Object.keys(touched).length > 0;
  }, [errors, touched]);

  return {
    values,
    errors,
    touched,
    isSubmitting,
    setValue,
    setValues,
    setTouched,
    validateField,
    validateForm,
    handleSubmit,
    reset,
    getFieldProps,
    hasError,
    getError,
    isValid
  };
};