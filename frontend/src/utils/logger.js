/**
 * Production-safe logging utility
 * Prevents console.log in production while maintaining debugging capabilities
 */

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
    // Always log errors, even in production, but sanitize sensitive data
    const sanitizedArgs = args.map(arg => {
      if (typeof arg === 'string') {
        return arg.replace(/Bearer\s+[A-Za-z0-9-_]+/g, 'Bearer [REDACTED]')
                 .replace(/password["\s]*[:\s]*["\s]*[^"}\s,]+/gi, 'password: [REDACTED]')
                 .replace(/api[_-]?key["\s]*[:\s]*["\s]*[^"}\s,]+/gi, 'api_key: [REDACTED]');
      }
      return arg;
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