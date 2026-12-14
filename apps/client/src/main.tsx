import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { AppErrorBoundary } from './app/AppErrorBoundary';
import './styles/global.css';

const root = document.getElementById('root');
if (!root) throw new Error('The application root is missing.');

createRoot(root, {
  onCaughtError: () => console.error('Unexpected library render error.'),
}).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
