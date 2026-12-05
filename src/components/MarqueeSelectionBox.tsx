'use client';

import React from 'react';
import type { MarqueeModifier, SelectionRect } from '../utils/marqueeSelectionLogic';

interface MarqueeSelectionBoxProps {
  box: SelectionRect | null;
  selectedCount: number;
  modifier: MarqueeModifier;
}

/**
 * Translucent File-Explorer-style rubber-band marquee overlay rendered while dragging across gallery cards.
 */
export const MarqueeSelectionBox: React.FC<MarqueeSelectionBoxProps> = ({
  box,
  selectedCount,
  modifier,
}) => {
  if (!box || (box.width < 2 && box.height < 2)) return null;

  const badgeText =
    modifier === 'add'
      ? `+ ${selectedCount} selected`
      : modifier === 'toggle'
        ? `± ${selectedCount} selected`
        : `${selectedCount} selected`;

  return (
    <div
      data-testid="marquee-selection-box"
      aria-hidden="true"
      style={{
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      }}
      className="fixed z-40 pointer-events-none rounded-[4px] border-[1.5px] border-[#2F6BFF] bg-[#2F6BFF]/14 dark:border-[#3B6CFF] dark:bg-[#3B6CFF]/18 shadow-[0_0_0_1px_rgba(47,107,255,0.12)]"
    >
      {box.width >= 68 && box.height >= 28 && (
        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#111113]/85 dark:bg-[#09090B]/90 text-white font-mono text-[10px] tabular-nums leading-none shadow-sm">
          {badgeText}
        </span>
      )}
    </div>
  );
};
