import React, { useState } from 'react';

interface MayapadaLogoProps {
  variant?: 'full' | 'mark' | 'sidebar' | 'header';
  customLogoUrl?: string;
  className?: string;
}

const OFFICIAL_LOGO_URL = '/assets/aistudio/LOGO_684a4f40.png';

/**
 * Crisp SVG fallback of the signature Mayapada dual-arc heart/wing emblem
 * in official Mayapada Blue (#0065A4) and Mayapada Green (#00A63E).
 */
export const MayapadaWingMark: React.FC<{ className?: string }> = ({ className = 'w-9 h-7' }) => (
  <svg
    viewBox="0 0 120 88"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M54.5 34.5C40.5 22.2 14.5 16.4 5.8 24.4C-2.8 32.3 10.6 55.4 33.8 66.2C48.5 73.1 65.5 75.5 77.2 74.6C65.2 71.1 50.8 64.2 42.1 55.1C33.4 46 31.8 36.2 38.4 33.6C44.5 31.2 51.2 33.6 54.5 34.5Z"
      fill="#064B78"
    />
    <path
      d="M54.5 34.5C61.2 16.5 79.4 2.4 91.6 4.1C103.8 5.8 97.6 33.4 81.8 53.5C69.4 69.3 49.4 79.8 37.8 83.2C48.6 74.8 61.5 61.5 67.6 48.2C73.2 36 72.1 26.8 66.2 26.2C61.1 25.7 56.8 30.8 54.5 34.5Z"
      fill="#159D98"
    />
  </svg>
);

export const MayapadaLogo: React.FC<MayapadaLogoProps> = ({
  variant = 'sidebar',
  customLogoUrl,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const logoSrc = customLogoUrl && customLogoUrl.startsWith('data:image/') ? customLogoUrl : OFFICIAL_LOGO_URL;

  if (variant === 'mark') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-[15px] bg-white/90 border border-white shadow-[0_6px_18px_rgba(6,75,120,0.12),inset_0_1px_1px_rgba(255,255,255,1)] p-2 ${className}`}
      >
        <MayapadaWingMark className="w-7 h-5" />
      </div>
    );
  }

  if (variant === 'full' || variant === 'header') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-[18px] bg-white/92 border border-white px-3.5 py-2 shadow-[0_8px_22px_rgba(6,75,120,0.10),inset_0_1px_1px_rgba(255,255,255,1)] ${className}`}
      >
        {!imgFailed ? (
          <img
            src={logoSrc}
            alt="Mayapada Hospital Kuningan"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-9 sm:h-10 w-auto max-w-[155px] object-contain select-none"
          />
        ) : (
          <div className="flex items-center gap-2.5">
            <MayapadaWingMark className="w-9 h-7 shrink-0" />
            <div className="leading-none">
              <p className="text-base font-extrabold tracking-tight text-[#064B78]">
                mayapada hospital
              </p>
              <p className="text-[10px] font-semibold italic text-[#159D98] mt-0.5">
                Experience Better Care
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2.5 min-w-0 ${className}`}>
      <div className="shrink-0 rounded-[14px] bg-white/95 border border-white p-1.5 shadow-[0_6px_16px_rgba(6,75,120,0.12),inset_0_1px_1px_rgba(255,255,255,1)] flex items-center justify-center">
        {!imgFailed ? (
          <img
            src={logoSrc}
            alt="Mayapada Hospital Kuningan"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-6 w-auto max-w-[76px] object-contain object-left select-none"
          />
        ) : (
          <MayapadaWingMark className="w-7 h-5" />
        )}
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-extrabold tracking-tight text-[#064B78] leading-tight truncate font-display">
          Audit Supervisi PPI
        </p>
        <p className="text-[10.5px] font-semibold text-[#159D98] truncate leading-tight mt-0.5">
          Mayapada Kuningan
        </p>
      </div>
    </div>
  );
};
