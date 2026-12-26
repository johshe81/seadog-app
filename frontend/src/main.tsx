import { App as NativeApp } from '@capacitor/app';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './components/tokens.css';
import './index.css';
import App from './App.tsx';
import { goBack } from './router';
import { getScreenCaptureAllowed, setScreenCaptureAllowed } from './screenCapture';

// Only fires on Android; without a listener the back gesture closes the app from any page.
NativeApp.addListener('backButton', () => { if (!goBack()) NativeApp.minimizeApp(); });

setScreenCaptureAllowed(getScreenCaptureAllowed());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
