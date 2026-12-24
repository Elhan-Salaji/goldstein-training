import { defineConfig } from 'vitest/config';

// Bausteine werden mit React Native Web zu HTML gerendert, so wie im Web-Export.
export default defineConfig({
  resolve: { alias: { 'react-native': 'react-native-web' } },
});
