// Simple rate limiter for API calls
class RateLimiter {
  constructor() {
    this.requests = new Map();
  }

  // Check if request is allowed based on rate limit
  isAllowed(key, maxRequests = 10, windowMs = 60000) {
    const now = Date.now();
    const windowStart = now - windowMs;
    
    // Get existing requests for this key
    let requestTimes = this.requests.get(key) || [];
    
    // Filter out old requests outside the window
    requestTimes = requestTimes.filter(time => time > windowStart);
    
    // Check if we're under the limit
    if (requestTimes.length >= maxRequests) {
      return false;
    }
    
    // Add current request
    requestTimes.push(now);
    this.requests.set(key, requestTimes);
    
    return true;
  }

  // Get time until next request is allowed
  getTimeUntilReset(key, maxRequests = 10, windowMs = 60000) {
    const now = Date.now();
    const windowStart = now - windowMs;
    
    let requestTimes = this.requests.get(key) || [];
    requestTimes = requestTimes.filter(time => time > windowStart);
    
    if (requestTimes.length < maxRequests) {
      return 0;
    }
    
    // Return time until oldest request expires
    const oldestRequest = Math.min(...requestTimes);
    return (oldestRequest + windowMs) - now;
  }

  // Clear all rate limit data
  clear() {
    this.requests.clear();
  }

  // Clear rate limit data for specific key
  clearKey(key) {
    this.requests.delete(key);
  }
}

// Create singleton instance
const rateLimiter = new RateLimiter();

// Higher-order function to wrap API calls with rate limiting
export const withRateLimit = (apiFunction, options = {}) => {
  const {
    maxRequests = 10,
    windowMs = 60000,
    keyGenerator = () => 'default',
    onRateLimited = null
  } = options;

  return async (...args) => {
    const key = keyGenerator(...args);
    
    if (!rateLimiter.isAllowed(key, maxRequests, windowMs)) {
      const timeUntilReset = rateLimiter.getTimeUntilReset(key, maxRequests, windowMs);
      
      if (onRateLimited) {
        onRateLimited(timeUntilReset);
      }
      
      throw new Error(`Rate limit exceeded. Try again in ${Math.ceil(timeUntilReset / 1000)} seconds.`);
    }
    
    return await apiFunction(...args);
  };
};

export default rateLimiter;