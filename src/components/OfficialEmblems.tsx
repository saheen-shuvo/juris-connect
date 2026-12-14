import React from 'react';

export const JurisConnectLogo: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="40" height="40" rx="10" fill="#064E3B" />
    <rect x="2" y="2" width="36" height="36" rx="8" stroke="#6EE7B7" strokeOpacity="0.55" strokeWidth="1.2" />
    <path d="M20 8V31" stroke="#6EE7B7" strokeWidth="2" strokeLinecap="round" />
    <path d="M13 31H27" stroke="#6EE7B7" strokeWidth="2" strokeLinecap="round" />
    <path d="M11 14H29" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
    <path d="M11 14L8.5 21.5C8.5 23.2 9.8 24.5 11.5 24.5C13.2 24.5 14.5 23.2 14.5 21.5L12 14" stroke="#ECFDF5" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M29 14L26.5 21.5C26.5 23.2 27.8 24.5 29.5 24.5C31.2 24.5 32.5 23.2 32.5 21.5L30 14" stroke="#ECFDF5" strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx="20" cy="14" r="2.2" fill="#A7F3D0" />
  </svg>
);

export const BangladeshCivicSeal: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="22" fill="#10B981" fillOpacity="0.14" stroke="#059669" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="17" stroke="#34D399" strokeWidth="1.2" strokeDasharray="3 2" />
    <path d="M24 12L26.5 18.5H33L27.8 22.5L29.8 29L24 25L18.2 29L20.2 22.5L15 18.5H21.5L24 12Z" fill="#059669" />
    <circle cx="24" cy="22" r="3" fill="#DC2626" />
  </svg>
);

export const NlasoInstitutionalSeal: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="42" height="42" rx="21" fill="#064E3B" stroke="#6EE7B7" strokeWidth="1.4" />
    <path d="M16 32V20M24 32V16M32 32V20" stroke="#6EE7B7" strokeWidth="2" strokeLinecap="round" />
    <path d="M13 34H35" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
    <path d="M13 18L24 12L35 18" stroke="#ECFDF5" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const BarCouncilSeal: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect x="4" y="4" width="40" height="40" rx="12" fill="#065F46" stroke="#6EE7B7" strokeWidth="1.2" />
    <path d="M16 15H32V33L24 28.5L16 33V15Z" stroke="#A7F3D0" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M20 21H28M20 24.5H26" stroke="#ECFDF5" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export const UdcDigitalSeal: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="24" cy="24" r="20" fill="#059669" />
    <circle cx="24" cy="24" r="7.5" fill="#DC2626" />
    <path d="M10 24H16.5M31.5 24H38M24 10V16.5M24 31.5V38" stroke="#ECFDF5" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
