export interface StackSliceResult {
  overlap: number;
  newX: number;
  newWidth: number;
  overhangX: number;
  overhangWidth: number;
  isPerfect: boolean;
  isMissed: boolean;
}

export function computeStackSlice(
  prevX: number,
  prevWidth: number,
  movingX: number,
  movingWidth: number,
  perfectTolerance = 6,
  maxWidth = 220,
  combo = 0
): StackSliceResult {
  const delta = movingX - prevX;
  const absDelta = Math.abs(delta);

  if (absDelta <= perfectTolerance) {
    const widen = combo >= 2 ? 4 : 0;
    const grownWidth = Math.min(maxWidth, prevWidth + widen);
    const grownX = prevX - (grownWidth - prevWidth) / 2;
    return {
      overlap: prevWidth,
      newX: grownX,
      newWidth: grownWidth,
      overhangX: 0,
      overhangWidth: 0,
      isPerfect: true,
      isMissed: false,
    };
  }

  const overlap = prevWidth - absDelta;
  if (overlap <= 0) {
    return {
      overlap: 0,
      newX: movingX,
      newWidth: 0,
      overhangX: movingX,
      overhangWidth: movingWidth,
      isPerfect: false,
      isMissed: true,
    };
  }

  const isRight = delta > 0;
  return {
    overlap,
    newX: isRight ? movingX : prevX,
    newWidth: overlap,
    overhangX: isRight ? prevX + prevWidth : movingX,
    overhangWidth: absDelta,
    isPerfect: false,
    isMissed: false,
  };
}

export function computeDriftCombo(driftTime: number, nearApex: boolean, fastCombo = false): number {
  const step = fastCombo ? 0.65 : 0.95;
  const base = 1 + Math.floor(driftTime / step);
  return Math.max(1, Math.min(4, base + (nearApex ? 1 : 0)));
}

export function computePocketWaveParams(level: number, speed = 1, difficulty = 1) {
  const clampedLevel = Math.max(1, level);
  const activeCount = Math.min(3, 1 + Math.floor((clampedLevel - 1) / 3));
  const baseWindow = Math.max(1.35, 3.1 - (clampedLevel - 1) * 0.14);
  const tileLifetime = baseWindow / Math.max(0.55, speed * (0.75 + difficulty * 0.25));
  return {
    activeCount,
    tileLifetime: Math.max(0.95, tileLifetime),
    pointsPerTap: 1 + Math.floor(clampedLevel / 4),
  };
}

export function computeJumpVelocity(baseJump: number, lowGravity = false): number {
  return lowGravity ? baseJump * 0.92 : baseJump;
}

export function applyVariableJumpCut(vy: number, cutFactor = 0.48): number {
  return vy < 0 ? vy * cutFactor : vy;
}

export function computeAirBonus(heightAboveGround: number, crossedRamp: boolean): number {
  if (crossedRamp) return 10;
  if (heightAboveGround > 75) return 2;
  return 0;
}

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0.016;
  return Math.min(rawDt, 0.05);
}
