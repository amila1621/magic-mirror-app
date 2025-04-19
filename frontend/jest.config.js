// frontend/jest.config.js
module.exports = {
    preset: 'react-native',
    setupFiles: ['./jest/setup.js'],
    transformIgnorePatterns: [
      'node_modules/(?!(react-native|@react-native|react-navigation|@react-navigation|@react-native-community|@react-native-async-storage|react-native-safe-area-context|react-native-gesture-handler|expo|@expo|expo-.*)/)',
    ],
    moduleNameMapper: {
      '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$': '<rootDir>/__mocks__/fileMock.js',
    },
    testEnvironment: 'node',
    // Remove the setupFilesAfterEnv line until we have all dependencies sorted out
    // setupFilesAfterEnv: ['@testing-library/jest-native/extend-expect'],
  }