/// <reference types="@capacitor/push-notifications" />
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'uz.androdex.app',
  appName: 'AndroDex',
  webDir: 'capacitor-web',
  server: {
    // Online-only Android wrapper: the WebView loads the production web app.
    url: 'https://androdex.vercel.app',
    cleartext: false,
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#0f172a',
  },
  plugins: {
    PushNotifications: {
      // Android displays notifications in the tray/heads-up while the app is
      // in the foreground as well as in the background.
      presentationOptions: ['sound', 'alert', 'banner', 'list'],
    },
  },
};

export default config;
