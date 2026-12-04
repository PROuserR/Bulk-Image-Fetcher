'use client';

import React from 'react';

interface FrameVaultLogoProps {
  className?: string;
}

/**
 * Precision optical aperture & crop viewfinder brand mark for FrameVault.
 */
export const FrameVaultLogo: React.FC<FrameVaultLogoProps> = ({
  className = 'w-7 h-7',
}) => {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-lg bg-[#111113] dark:bg-[#18181D] border border-black/15 dark:border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] shrink-0 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" className="w-[68%] h-[68%]">
        {/* Precision crop viewfinder corners */}
        <path
          d="M4.5 8.5V5.5C4.5 4.948 4.948 4.5 5.5 4.5H8.5M15.5 4.5H18.5C19.052 4.5 19.5 4.948 19.5 5.5V8.5M19.5 15.5V18.5C19.5 19.052 19.052 19.5 18.5 19.5H15.5M8.5 19.5H5.5C4.948 19.5 4.5 19.052 4.5 18.5V15.5"
          stroke="#4F7BFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        {/* Optical lens ring & iris center */}
        <circle
          cx="12"
          cy="12"
          r="3.85"
          stroke="#F4F4F6"
          strokeWidth="1.5"
        />
        <circle cx="12" cy="12" r="1.35" fill="#4F7BFF" />
      </svg>
    </span>
  );
};
