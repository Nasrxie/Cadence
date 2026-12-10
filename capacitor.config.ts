import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cadence.app',
  appName: 'Cadence',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'LIGHT',
      backgroundColor: '#F7F6F2',
    },
    LocalNotifications: {
      iconColor: '#C85A32',
    },
  },
};

export default config;
