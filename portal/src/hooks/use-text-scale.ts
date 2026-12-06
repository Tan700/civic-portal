"use client";

import * as React from "react";

export const TEXT_SCALE_STEPS = [87.5, 100, 125, 150, 175, 200] as const;
const DEFAULT_SCALE = 100;

export function useTextScale() {
  const [scalePercent, setScalePercent] = React.useState<number>(DEFAULT_SCALE);

  const applyScale = React.useCallback((nextPercent: number) => {
    const clamped = Math.min(200, Math.max(87.5, nextPercent));
    setScalePercent(clamped);
    if (typeof document !== "undefined") {
      const px = (16 * clamped) / 100;
      document.documentElement.style.setProperty("--root-font-size", `${px}px`);
    }
  }, []);

  const decrease = React.useCallback(() => {
    const idx = TEXT_SCALE_STEPS.findIndex((step) => step >= scalePercent);
    const prevIdx = Math.max(0, (idx === -1 ? 1 : idx) - 1);
    const prevValue = TEXT_SCALE_STEPS[prevIdx];
    if (prevValue !== undefined) applyScale(prevValue);
  }, [applyScale, scalePercent]);

  const reset = React.useCallback(() => {
    applyScale(DEFAULT_SCALE);
  }, [applyScale]);

  const increase = React.useCallback(() => {
    const idx = TEXT_SCALE_STEPS.findIndex((step) => step >= scalePercent);
    const nextIdx = Math.min(TEXT_SCALE_STEPS.length - 1, (idx === -1 ? 1 : idx) + 1);
    const nextValue = TEXT_SCALE_STEPS[nextIdx];
    if (nextValue !== undefined) applyScale(nextValue);
  }, [applyScale, scalePercent]);

  const minScale = TEXT_SCALE_STEPS[0];
  const maxScale = TEXT_SCALE_STEPS[TEXT_SCALE_STEPS.length - 1] ?? 200;

  return {
    scalePercent,
    canDecrease: scalePercent > minScale,
    canIncrease: scalePercent < maxScale,
    decrease,
    reset,
    increase
  };
}
