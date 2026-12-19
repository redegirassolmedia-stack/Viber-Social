import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Optional PWA enhancement — fail silently if blocked by browser privacy policy
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
