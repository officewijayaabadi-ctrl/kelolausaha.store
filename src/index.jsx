import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import './styles/design-system.css';
import App from './App';
import PublicLaundryReceipt from './PublicLaundryReceipt.jsx';
import reportWebVitals from './reportWebVitals';

const root = ReactDOM.createRoot(document.getElementById('root'));
const receiptToken = new URLSearchParams(window.location.hash.slice(1)).get('receipt');
root.render(
  <React.StrictMode>
    {receiptToken ? <PublicLaundryReceipt token={receiptToken} /> : <App />}
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
