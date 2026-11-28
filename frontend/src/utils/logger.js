/**
 * Production-safe logging utility
 * Prevents console.log in production while maintaining debugging capabilities
 */

import { redactSensitive } from './redact';

const isDevelopment = __DEV__ || process.env.NODE_ENV !== 'production';

class Logger {
  static log(...args) {
    if (isDevelopment) {
      console.log(...args);
    }
  }

  static warn(...args) {
    if (isDevelopment) {
      console.warn(...args);
    }
  }

  static error(...args) {
    // Always log errors, even in production, but sanitize sensitive data.
    // Error objects are reduced to name and message: an axios error carries
    // the request config, whose body can hold a password.
    const sanitizedArgs = args.map(arg => {
      if (arg instanceof Error) {
        return `${arg.name}: ${redactSensitive(arg.message)}`;
      }
      return redactSensitive(arg);
    });
    console.error(...sanitizedArgs);
  }

  static info(...args) {
    if (isDevelopment) {
      console.info(...args);
    }
  }

  static debug(...args) {
    if (isDevelopment && process.env.EXPO_DEV_DEBUG) {
      console.debug('[DEBUG]', ...args);
    }
  }

  // Network-specific logging
  static network(method, url, data = null) {
    if (isDevelopment) {
      console.log(`🌐 ${method} ${url}`, data ? { data } : '');
    }
  }

  // Auth-specific logging (sanitized)
  static auth(message, userData = null) {
    if (isDevelopment) {
      const sanitized = userData && typeof userData === 'object' ? {
        ...userData,
        token: userData.token ? `${userData.token.substring(0, 20)}...` : undefined,
        password: userData.password ? '[REDACTED]' : undefined
      } : userData;
      console.log(`🔐 ${message}`, sanitized);
    }
  }
}

export default Logger;