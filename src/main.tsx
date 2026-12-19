import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@ui/App'
import { createGame } from '@client/game'
import './styles.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('Root element not found')
}

createRoot(root).render(
  <StrictMode>
    <div className="game-shell">
      <div id="phaser-container" className="game-canvas" />
      <App />
    </div>
  </StrictMode>,
)

const phaserContainer = document.getElementById('phaser-container')

if (phaserContainer) {
  createGame(phaserContainer)
}
