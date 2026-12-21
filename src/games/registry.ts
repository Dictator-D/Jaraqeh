import type { EngineId, GameConfig, GameHudSnapshot, TweakableMiniGameEngine } from '../types/app';
import { AsphaltApexEngine } from './AsphaltApex';
import { PocketGridEngine } from './PocketGrid';
import { StudioStackEngine } from './StudioStack';
import { RooftopHopEngine } from './RooftopHop';

export function createMiniGameEngine(
  engineId: EngineId,
  canvas: HTMLCanvasElement,
  config: GameConfig,
  initialBest: number,
  onHud: (hud: GameHudSnapshot) => void,
  instanceKey?: string
): TweakableMiniGameEngine {
  switch (engineId) {
    case 'asphalt-apex':
      return new AsphaltApexEngine(canvas, config, initialBest, onHud, instanceKey);
    case 'pocket-grid':
      return new PocketGridEngine(canvas, config, initialBest, onHud, instanceKey);
    case 'studio-stack':
      return new StudioStackEngine(canvas, config, initialBest, onHud, instanceKey);
    case 'rooftop-hop':
    default:
      return new RooftopHopEngine(canvas, config, initialBest, onHud, instanceKey);
  }
}
