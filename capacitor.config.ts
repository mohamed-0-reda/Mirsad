import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mohamedreda.mirsad',
  appName: 'Mirsad',
  webDir: 'dist/pharma-stock/browser',
  backgroundColor: '#f6f8fc',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
