import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { MotionConfig } from 'framer-motion';
import { App } from './App';
import { LibraryProvider } from './context/LibraryContext';
import { OwnerProvider } from './context/OwnerContext';
import { ToastProvider } from './context/ToastContext';
import { UIProvider } from './context/UIContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <ToastProvider>
          <OwnerProvider>
            <LibraryProvider>
              <UIProvider>
                <App />
              </UIProvider>
            </LibraryProvider>
          </OwnerProvider>
        </ToastProvider>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
