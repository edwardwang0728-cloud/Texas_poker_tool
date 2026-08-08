import { ControlPage } from './pages/ControlPage';
import { DisplayPage } from './pages/DisplayPage';
import { HomePage } from './pages/HomePage';

export function App() {
  const route = window.location.pathname.replace(/\/+$/, '') || '/';
  if (route === '/display') return <DisplayPage />;
  if (route === '/control') return <ControlPage />;
  return <HomePage />;
}
