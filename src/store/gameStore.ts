import { create } from 'zustand'

export interface GameStore {
  sceneId: string
  setSceneId: (sceneId: string) => void
}

export const useGameStore = create<GameStore>((set) => ({
  sceneId: 'boot',
  setSceneId: (sceneId) => set({ sceneId }),
}))
