import Phaser from 'phaser'

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot')
  }

  create() {
    this.cameras.main.setBackgroundColor('#111827')

    const width = this.scale.width
    const height = this.scale.height

    this.add
      .text(width / 2, height / 2 - 35, 'TURN-BASED RPG', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '72px',
        fontStyle: 'bold',
        color: '#f8fafc',
        align: 'center',
      })
      .setOrigin(0.5)

    this.add
      .rectangle(width / 2, height / 2 + 40, 420, 220, 0x334155)
      .setStrokeStyle(8, 0x94a3b8)

    this.add
      .text(width / 2, height / 2 + 40, 'Placeholder scene', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '32px',
        color: '#cbd5e1',
        align: 'center',
      })
      .setOrigin(0.5)
  }
}

export function createGame(parent: HTMLElement): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 1920,
    height: 1080,
    backgroundColor: '#111827',
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      antialias: true,
      roundPixels: true,
    },
    scene: [BootScene],
  })
}
