import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL ?? 'http://10.0.2.2:3000';

const config: CapacitorConfig = {
  appId: 'com.ttggroup.business',
  appName: 'TTG Business',
  webDir: 'capacitor-web',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
