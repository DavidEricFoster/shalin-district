import { useGameStore } from '@store/gameStore'

export function App() {
  const sceneId = useGameStore((state) => state.sceneId)

  return (
    <div className="game-overlay" aria-live="polite">
      <div className="project-marker">
        <span>Vertical Slice</span>
        <strong>{sceneId}</strong>
      </div>
    </div>
  )
}
