export interface InstitutionalAuthority {
  id: string;
  name: string;
  nameBn: string;
  domain: string;
  websiteUrl: string;
  logoPath: string;
  /**
   * Verified official institutional asset source URLs retained for maintenance:
   * - Government portals under National Portal (nlaso, mowca, minland, minlaw) use the official
   *   Bangladesh Government Seal served at /site-assets/images/logo.png (vectorized on Wikimedia Commons).
   * - Specialized agencies (NHRC, Bangladesh Police, DSS, Bar Council, Prisons, Supreme Court)
   *   use their verified agency-specific emblems.
   */
  sourceUrl: string;
  shortCode: string;
}

export const BANGLADESH_INSTITUTIONS: InstitutionalAuthority[] = [
  {
    id: 'nlaso',
    name: 'National Legal Aid Services Organization (NLASO)',
    nameBn: 'জাতীয় আইনগত সহায়তা প্রদান সংস্থা (NLASO)',
    domain: 'nlaso.gov.bd',
    websiteUrl: 'https://nlaso.gov.bd/',
    logoPath: '/logos/govt_seal.svg',
    sourceUrl: 'https://nlaso.gov.bd/site-assets/images/logo.png',
    shortCode: 'NLASO',
  },
  {
    id: 'nhrc',
    name: 'National Human Rights Commission Bangladesh (NHRC)',
    nameBn: 'জাতীয় মানবাধিকার কমিশন বাংলাদেশ',
    domain: 'nhrc.org.bd',
    websiteUrl: 'https://nhrc.org.bd/',
    logoPath: '/logos/nhrc_logo.gif',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/en/9/9c/National_Human_Rights_Commission_of_Bangladesh_Logo.gif',
    shortCode: 'NHRC',
  },
  {
    id: 'police',
    name: 'Bangladesh Police',
    nameBn: 'বাংলাদেশ পুলিশ',
    domain: 'police.gov.bd',
    websiteUrl: 'https://www.police.gov.bd/',
    logoPath: '/logos/police.svg',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/commons/7/75/Bangladesh_Police_Emblem.svg',
    shortCode: 'POLICE',
  },
  {
    id: 'mowca',
    name: 'Ministry of Women and Children Affairs',
    nameBn: 'মহিলা ও শিশু বিষয়ক মন্ত্রণালয়',
    domain: 'mowca.gov.bd',
    websiteUrl: 'https://mowca.gov.bd/',
    logoPath: '/logos/govt_seal.svg',
    sourceUrl: 'https://mowca.gov.bd/site-assets/images/logo.png',
    shortCode: 'MoWCA',
  },
  {
    id: 'minland',
    name: 'Ministry of Land',
    nameBn: 'ভূমি মন্ত্রণালয়',
    domain: 'minland.gov.bd',
    websiteUrl: 'https://minland.gov.bd/',
    logoPath: '/logos/govt_seal.svg',
    sourceUrl: 'https://minland.gov.bd/site-assets/images/logo.png',
    shortCode: 'MINLAND',
  },
  {
    id: 'minlaw',
    name: 'Ministry of Law, Justice and Parliamentary Affairs',
    nameBn: 'আইন, বিচার ও সংসদ বিষয়ক মন্ত্রণালয়',
    domain: 'minlaw.gov.bd',
    websiteUrl: 'https://minlaw.gov.bd/',
    logoPath: '/logos/govt_seal.svg',
    sourceUrl: 'https://minlaw.gov.bd/site-assets/images/logo.png',
    shortCode: 'MINLAW',
  },
  {
    id: 'dss',
    name: 'Department of Social Services',
    nameBn: 'সমাজসেবা অধিদফতর',
    domain: 'dss.gov.bd',
    websiteUrl: 'https://dss.gov.bd/',
    logoPath: '/logos/dss_logo.jpg',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/bn/8/8f/%E0%A6%B8%E0%A6%AE%E0%A6%BE%E0%A6%9C%E0%A6%B8%E0%A7%87%E0%A6%AC%E0%A6%BE_%E0%A6%85%E0%A6%A7%E0%A6%BF%E0%A6%A6%E0%A6%AB%E0%A6%A4%E0%A6%B0%E0%A7%87%E0%A6%B0_%E0%A6%B2%E0%A7%8B%E0%A6%97%E0%A7%8B.jpg',
    shortCode: 'DSS',
  },
  {
    id: 'barcouncil',
    name: 'Bangladesh Bar Council',
    nameBn: 'বাংলাদেশ বার কাউন্সিল',
    domain: 'barcouncil.gov.bd',
    websiteUrl: 'https://barcouncil.gov.bd/',
    logoPath: '/logos/barcouncil.png',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/en/3/3f/Bangladesh_Bar_Council_logo.png',
    shortCode: 'BBC',
  },
  {
    id: 'prison',
    name: 'Department of Prisons',
    nameBn: 'কারা অধিদফতর',
    domain: 'prison.gov.bd',
    websiteUrl: 'https://prison.gov.bd/',
    logoPath: '/logos/prison_logo.png',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/en/b/b2/Bangladesh_Jail_Logo.png',
    shortCode: 'PRISONS',
  },
  {
    id: 'supremecourt',
    name: 'Supreme Court of Bangladesh',
    nameBn: 'বাংলাদেশ সুপ্রীম কোর্ট',
    domain: 'supremecourt.gov.bd',
    websiteUrl: 'https://www.supremecourt.gov.bd/',
    logoPath: '/logos/supremecourt.svg',
    sourceUrl: 'https://upload.wikimedia.org/wikipedia/commons/1/1a/Logo_of_the_Supreme_Court_of_Bangladesh.svg',
    shortCode: 'SCBD',
  },
];
