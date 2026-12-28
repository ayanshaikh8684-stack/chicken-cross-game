import React from 'react';

interface ChickenLogoProps {
  className?: string;
}

export const ChickenLogo: React.FC<ChickenLogoProps> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 40 40"
    className={className}
    aria-hidden="true"
  >
    {/* Background shield */}
    <rect x="2" y="2" width="36" height="36" rx="10" fill="#2c4c2f" stroke="#5c8e58" strokeWidth="1.5" />
    {/* Comb */}
    <circle cx="17" cy="11.5" r="3" fill="#dc2626" />
    <circle cx="21" cy="10.2" r="3.4" fill="#ef4444" />
    <circle cx="24.5" cy="12" r="2.7" fill="#dc2626" />
    {/* Head & plump body */}
    <ellipse cx="20" cy="24.5" rx="10.5" ry="9" fill="#f7f1e3" stroke="#574f45" strokeWidth="1.4" />
    <circle cx="20.5" cy="17.5" r="7.2" fill="#fffdf7" stroke="#574f45" strokeWidth="1.4" />
    {/* Wing */}
    <ellipse cx="13.5" cy="25.5" rx="3.4" ry="5" fill="#e5dcc9" stroke="#6c655d" strokeWidth="1.1" transform="rotate(14 13.5 25.5)" />
    {/* Beak */}
    <path d="M26.5 16.2 L32.5 18.2 L26.5 20.5 Z" fill="#f59e0b" stroke="#92400e" strokeWidth="1" strokeLinejoin="round" />
    {/* Wattle */}
    <ellipse cx="26" cy="22" rx="1.8" ry="2.6" fill="#dc2626" />
    {/* Eye */}
    <circle cx="23.2" cy="16.4" r="1.7" fill="#111827" />
    <circle cx="23.8" cy="15.8" r="0.65" fill="#ffffff" />
    {/* Feet */}
    <path d="M16.5 32.5 L16.5 35.5 M14.5 35.5 L18.5 35.5 M23.5 32.5 L23.5 35.5 M21.5 35.5 L25.5 35.5" stroke="#d97706" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);
