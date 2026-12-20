import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ErrorBoundary from './public/ErrorBoundary';
import 'leaflet/dist/leaflet.css';
import './styles.css';
import './public/public.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={<main style={{ padding: 24 }}><h1>화면을 불러오지 못했습니다.</h1><p>새로고침하거나 2D 시뮬레이터를 여세요.</p><p><a href="#/lab">시뮬레이터</a></p></main>}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}
