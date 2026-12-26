import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.seadog.app',
  appName: 'SeaDog',
  webDir: 'dist',
  zoomEnabled: true,
  // Password managers save the WebView origin. A subdomain of the production host matches the same Bitwarden entry; the bare host itself can't be used because the WebView would then serve /api media requests from the bundle.
  server: { hostname: 'app.seadog-production.up.railway.app', androidScheme: 'https' },
  plugins: {
    // Native HTTP keeps the auth cookie in the OS cookie jar, so the server's SameSite=Strict cookie and lack of CORS still work cross-origin.
    CapacitorHttp: { enabled: true },
    CapacitorCookies: { enabled: true },
  },
};

export default config;
