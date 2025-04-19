// frontend/src/utils/__tests__/validators.test.js
import { isValidEmail, validatePassword, isValidName } from '../validators';

describe('Validators', () => {
  // Email validation tests
  describe('isValidEmail', () => {
    test('should return true for valid email', () => {
      expect(isValidEmail('test@example.com')).toBe(true);
    });

    test('should return false for invalid email', () => {
      expect(isValidEmail('test@')).toBe(false);
      expect(isValidEmail('test')).toBe(false);
      expect(isValidEmail('')).toBe(false);
    });
  });

  // Password validation tests
  describe('validatePassword', () => {
    test('should validate strong password', () => {
      const result = validatePassword('Password123');
      expect(result.isValid).toBe(true);
    });

    test('should reject weak password', () => {
      const result = validatePassword('pass');
      expect(result.isValid).toBe(false);
    });
  });

  // Name validation tests
  describe('isValidName', () => {
    test('should return true for valid name', () => {
      expect(isValidName('John Doe')).toBe(true);
    });

    test('should return false for invalid name', () => {
      expect(isValidName('')).toBe(false);
      expect(isValidName('a')).toBe(false);
    });
  });
});