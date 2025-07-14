// Simple Jest setup for basic testing without React Native dependencies

// Mock console methods to reduce noise
global.console = {
  ...console,
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
};

// Mock fetch for API tests
global.fetch = jest.fn();

// Basic setup for tests
beforeEach(() => {
  jest.clearAllMocks();
});