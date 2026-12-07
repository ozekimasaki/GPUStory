import 'glisse/styles.css';
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';

const w = window as unknown as Record<string, unknown>;
w.__scBootId = Date.now();
w.__scErrors = [];
window.addEventListener('error', (e) => (w.__scErrors as string[]).push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => (w.__scErrors as string[]).push(String(e.reason)));

createRoot(document.getElementById('root')!).render(<App />);