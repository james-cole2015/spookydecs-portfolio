import React from 'react';
import ReactDOM from 'react-dom/client';
import { HeroUIProvider } from '@heroui/react';
import { ConfigProvider, ThemeProvider } from '@spookydecs/ui';
import App from './App';
import './index.css';

// Public, pre-identity page: no auth bundle. ConfigProvider reads the public
// /admin/config (no token) so the API endpoint comes from config, not a literal.
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <HeroUIProvider>
        <ConfigProvider>
          <App />
        </ConfigProvider>
      </HeroUIProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
