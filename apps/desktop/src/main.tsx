import { createRoot } from 'react-dom/client'
import App from './App'
import { SnipOverlay } from './components/SnipOverlay'
import './styles/studio.css'
createRoot(document.getElementById('root')!).render(
  new URLSearchParams(location.search).has('snip') ? <SnipOverlay /> : <App />,
)
