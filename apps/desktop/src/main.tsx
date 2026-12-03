import { useLayoutEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { SnipOverlay } from './components/SnipOverlay'
import { useSettings } from './store/settingsStore'
import './styles/studio.css'
const snip = new URLSearchParams(location.search).has('snip')

function DesktopRoot() {
  const theme = useSettings((s) => s.theme)
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return snip ? <SnipOverlay /> : <App />
}
createRoot(document.getElementById('root')!).render(<DesktopRoot />)
