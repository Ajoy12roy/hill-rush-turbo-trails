import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: the game engine owns a requestAnimationFrame loop and
// double-mounting in dev would spawn two engines on one canvas.
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<App />);
