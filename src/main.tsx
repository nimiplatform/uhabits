import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { attachUhabitsIntegrationProvider } from './nimi/habits-provider';
import './index.css';

attachUhabitsIntegrationProvider();

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
