import './styles/main.css';
import { createApp } from './ui/app';

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    createApp();
  });
} else {
  createApp();
}
