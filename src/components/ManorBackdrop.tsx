import React, { useState } from 'react';

const STITCH_MANOR_BG_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrDa1maIDx4MdM5RcoE4gXa6Oy3SdU4fzcXMNiobzsFLfaqQNA3OMK90r_DZk-i182Vi83bkwa2WnV4PUMLQ7rAA2ucFYTclsFkhnn7MhcK8a9Q-TlgC7VZFxl2-pCweGefhzn2k5TuBUOHsvZ4rtZCDcO9CWHmx64FyRvigYBOvYL_otD5gxMhJjpOL8g4-wKM5AoyMIDbSuinJ7V_-bfS-_VfGYlWxvjHlTI_hb838qvI6w4heso2OqRE';

interface ManorBackdropProps {
  opacityClass?: string;
}

export const ManorBackdrop: React.FC<ManorBackdropProps> = ({
  opacityClass = 'opacity-[0.14]',
}) => {
  const [src, setSrc] = useState(STITCH_MANOR_BG_URL);

  return (
    <>
      <img
        id="manor-bg-art"
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => {
          if (src !== '/manor-bg.jpg') {
            setSrc('/manor-bg.jpg');
          }
        }}
        className={`fixed inset-0 w-full h-full object-cover pointer-events-none z-0 ${opacityClass}`}
      />
      <svg
        id="manor-grain"
        className="fixed inset-0 w-full h-full pointer-events-none z-50 opacity-[0.025]"
        aria-hidden="true"
      >
        <filter id="manorNoise">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#manorNoise)" />
      </svg>
    </>
  );
};
