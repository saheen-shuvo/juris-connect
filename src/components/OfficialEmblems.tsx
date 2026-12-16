import React, { useState } from 'react';

interface EmblemProps {
  className?: string;
}

export const JurisConnectLogo: React.FC<EmblemProps> = ({ className = 'w-8 h-8' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <rect width="48" height="48" rx="12" fill="#064E3B" />
        <rect x="2.5" y="2.5" width="43" height="43" rx="10" stroke="#34D399" strokeWidth="1.5" strokeOpacity="0.6" />
        <path d="M24 9V39" stroke="#6EE7B7" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M14 39H34" stroke="#6EE7B7" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M12 16H36" stroke="#34D399" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M12 16L9 24.5C9 26.4 10.6 28 12.5 28C14.4 28 16 26.4 16 24.5L13 16" stroke="#ECFDF5" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M36 16L33 24.5C33 26.4 34.6 28 36.5 28C38.4 28 40 26.4 40 24.5L37 16" stroke="#ECFDF5" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="24" cy="15" r="2.5" fill="#A7F3D0" />
        <circle cx="24" cy="31" r="3.5" fill="#10B981" stroke="#ECFDF5" strokeWidth="1.5" />
      </svg>
    );
  }

  return (
    <img
      src="/assets/aistudio/image_369eb94b.png"
      alt="JurisConnect Official Website Logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-full object-contain bg-white p-0.5 border border-[#34D399]/50`}
    />
  );
};

export const BangladeshCivicSeal: React.FC<EmblemProps> = ({ className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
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
  }

  return (
    <div className={`${className} rounded-full bg-white p-1 border border-[#CBECE0] flex items-center justify-center overflow-hidden`}>
      <img
        src="/logos/govt_seal.svg"
        alt="People's Republic of Bangladesh National Seal"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
};

export const NlasoInstitutionalSeal: React.FC<EmblemProps> = ({ className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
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
  }

  return (
    <div className={`${className} rounded-full bg-white p-1 border border-[#CBECE0] flex items-center justify-center overflow-hidden`}>
      <img
        src="/logos/supremecourt.svg"
        alt="Supreme Court and NLASO Judicial Seal"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
};

export const BarCouncilSeal: React.FC<EmblemProps> = ({ className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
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
  }

  return (
    <div className={`${className} rounded-xl bg-white p-1 border border-[#CBECE0] flex items-center justify-center overflow-hidden`}>
      <img
        src="/logos/barcouncil.png"
        alt="Bangladesh Bar Council Seal"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
};

export const UdcDigitalSeal: React.FC<EmblemProps> = ({ className = 'w-10 h-10' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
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
  }

  return (
    <div className={`${className} rounded-full bg-white p-1 border border-[#CBECE0] flex items-center justify-center overflow-hidden`}>
      <img
        src="/logos/dss_logo.jpg"
        alt="Union Digital Centre and Social Services Seal"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain rounded-full"
      />
    </div>
  );
};
