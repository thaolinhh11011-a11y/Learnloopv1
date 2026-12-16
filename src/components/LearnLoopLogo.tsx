import React from 'react';

interface LearnLoopLogoProps {
  className?: string;
  size?: 'sm' | 'md';
}

export const LearnLoopLogo: React.FC<LearnLoopLogoProps> = ({ className = '', size = 'md' }) => {
  const iconSize = size === 'sm' ? 'h-8 w-8' : 'h-10 w-10';
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        viewBox="0 0 48 48"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect x="2" y="2" width="44" height="44" rx="14" fill="#FFF5E6" stroke="#65432F" strokeWidth="2.5" />
        {/* Vòng lặp mềm mại */}
        <path
          d="M12 22 C12 13 22 10 29 14"
          fill="none"
          stroke="#F37021"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <polygon points="32,16 25,17 29,10" fill="#F37021" />
        <path
          d="M36 26 C36 35 26 38 19 34"
          fill="none"
          stroke="#0066B3"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <polygon points="16,32 23,31 19,38" fill="#0066B3" />
        {/* Quyển sách mở ở trung tâm */}
        <path
          d="M17 20 Q24 18 24 22 Q24 18 31 20 L31 30 Q24 28 24 31 Q24 28 17 30 Z"
          fill="#FFD66B"
          stroke="#65432F"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <line x1="24" y1="22" x2="24" y2="31" stroke="#65432F" strokeWidth="1.8" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight text-[#243247]">
        Learn<span className="text-[#F37021]">Loop</span>
      </span>
    </span>
  );
};
