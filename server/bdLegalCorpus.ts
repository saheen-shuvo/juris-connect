export interface LegalKnowledgeEntry {
  id: string;
  actTitle: string;
  actTitleBn: string;
  year: number;
  section: string;
  allowedSectionTokens: string[];
  category: string;
  keywords: string[];
  excerpt: string;
  sourceRef: string;
}

export interface CorpusCoverageGap {
  topic: string;
  missingSources: string;
  safeFallbackBehavior: string;
}

export const BD_LEGAL_CORPUS: LegalKnowledgeEntry[] = [
  {
    id: 'lasa-2000-s2-s7',
    actTitle: 'Legal Aid Services Act, 2000 (Act No. VI of 2000)',
    actTitleBn: 'আইনগত সহায়তা প্রদান আইন, ২০০০',
    year: 2000,
    section: 'Sections 2, 7 & Legal Aid Eligibility Policy',
    allowedSectionTokens: ['2', '7'],
    category: 'Eligibility & NLASO',
    keywords: [
      'legal aid', 'eligibility', 'poor', 'indigent', 'income', 'nlaso', 'dlao', '16699',
      'free lawyer', 'dlac', 'আইনগত সহায়তা', 'দরিদ্র', 'যোগ্যতা', 'আয়', 'বিনামূল্যে আইনজীবী', 'লিগাল এইড',
    ],
    excerpt:
      'Provides state-funded legal advice, panel advocate representation, mediation, and court fee assistance to financially insolvent citizens, distressed women, children, acid/trafficking survivors, and vulnerable workers through District Legal Aid Committees (DLAC) chaired by the District & Sessions Judge.',
    sourceRef: 'Laws of Bangladesh — Act VI of 2000 (bdlaws.minlaw.gov.bd)',
  },
  {
    id: 'fca-2023-maintenance',
    actTitle: 'Family Courts Act, 2023 (Act No. XXVI of 2023)',
    actTitleBn: 'পারিবারিক আদালত আইন, ২০২৩',
    year: 2023,
    section: 'Sections 5, 10 & 14 (Jurisdiction, Pre-Trial Reconciliation & Maintenance)',
    allowedSectionTokens: ['5', '10', '14'],
    category: 'Family & Maintenance',
    keywords: [
      'maintenance', 'alimony', 'dower', 'denmohor', 'divorce', 'custody', 'guardianship',
      'family court', 'wife', 'child', 'husband', 'ভরণপোষণ', 'দেনমোহর', 'তালাক', 'পারিবারিক আদালত',
      'সন্তান', 'স্বামী', 'বিবাহ', 'খরচ', 'ভরণ',
    ],
    excerpt:
      'Family Courts hold exclusive jurisdiction over suits relating to dissolution of marriage, restitution of conjugal rights, dower (denmohor), maintenance (ভরণপোষণ) for wife and children, and guardianship/custody. Sections 10 & 14 prioritize pre-trial reconciliation and Alternative Dispute Resolution.',
    sourceRef: 'Laws of Bangladesh — Family Courts Act, 2023',
  },
  {
    id: 'dvppa-2010-protection',
    actTitle: 'Domestic Violence (Prevention and Protection) Act, 2010',
    actTitleBn: 'পারিবারিক সহিংসতা (প্রতিরোধ ও সুরক্ষা) আইন, ২০১০',
    year: 2010,
    section: 'Sections 14, 15, 16 & 17 (Protection, Residence & Compensation Orders)',
    allowedSectionTokens: ['14', '15', '16', '17'],
    category: 'Domestic Violence',
    keywords: [
      'domestic violence', 'abuse', 'threat', 'beating', 'assault', 'eviction', 'matrimonial home',
      'protection order', 'residence order', 'পারিবারিক সহিংসতা', 'নির্যাতন', 'সুরক্ষা আদেশ', 'মারধর', 'বাড়ি থেকে বের', 'হুমকি',
    ],
    excerpt:
      'Empowers Judicial Magistrates to issue interim and final Protection Orders (সুরক্ষা আদেশ), Residence Orders preventing eviction from shared household (Section 15), Monetary Compensation/Maintenance Orders (Section 16), and safe shelter/custody directions (Section 17) for women and children facing physical, psychological, sexual, or economic abuse.',
    sourceRef: 'Laws of Bangladesh — Act LVIII of 2010',
  },
  {
    id: 'dpa-2018-dowry',
    actTitle: 'Dowry Prohibition Act, 2018 (Act No. XXXIX of 2018)',
    actTitleBn: 'যৌতুক নিরোধ আইন, ২০১৮',
    year: 2018,
    section: 'Sections 3 & 4 (Penalty for Demanding, Giving or Taking Dowry)',
    allowedSectionTokens: ['3', '4'],
    category: 'Domestic Violence',
    keywords: [
      'dowry', 'joutuk', 'demand money', 'marriage demand', 'যৌতুক', 'টাকা দাবি', 'যৌতুক নিরোধ',
    ],
    excerpt:
      'Criminalizes demanding dowry (Section 3) and giving, taking, or abetting dowry (Section 4) in connection with marriage. Victims may also seek parallel protective and residence relief under the Domestic Violence (Prevention and Protection) Act, 2010.',
    sourceRef: 'Laws of Bangladesh — Act XXXIX of 2018',
  },
  {
    id: 'mflo-1961-s7-s9',
    actTitle: 'Muslim Family Laws Ordinance, 1961',
    actTitleBn: 'মুসলিম পারিবারিক আইন অধ্যাদেশ, ১৯৬১',
    year: 1961,
    section: 'Sections 4, 6, 7 & 9 (Succession, Polygamy, Talaq Notice & Maintenance Recovery)',
    allowedSectionTokens: ['4', '6', '7', '9'],
    category: 'Family & Maintenance',
    keywords: [
      'kabinnama', 'nikah', 'talaq', 'arbitration council', 'chairman', 'union parishad',
      'second marriage', 'succession', 'orphaned grandchild', 'কাবিননামা', 'চেয়ারম্যান', 'সালিশি পরিষদ', 'দ্বিতীয় বিয়ে', 'ভরণপোষণ',
    ],
    excerpt:
      'Section 4 preserves inheritance shares for children of a predeceased child. Section 7 mandates written notice of talaq to the Union Parishad/Pourashava Chairman and copy to the wife for a 90-day Arbitration Council reconciliation period. Section 9 allows a wife to apply to the Chairman for recovery of unpaid maintenance as arrears of land revenue.',
    sourceRef: 'Laws of Bangladesh — Ordinance VIII of 1961',
  },
  {
    id: 'labour-2006-wages',
    actTitle: 'Bangladesh Labour Act, 2006 (Amended 2018)',
    actTitleBn: 'বাংলাদেশ শ্রম আইন, ২০০৬',
    year: 2006,
    section: 'Sections 26, 33, 120–124, 132 & 150 (Termination, Grievance, Wages & Workplace Injury)',
    allowedSectionTokens: ['26', '33', '120', '121', '122', '123', '124', '132', '150'],
    category: 'Labor & Wages',
    keywords: [
      'wage', 'salary', 'overtime', 'factory', 'garment', 'termination', 'dismissal', 'severance',
      'maternity', 'worker', 'labor court', 'injury', 'deduction', 'বেতন', 'মজুরি', 'শ্রমিক',
      'গার্মেন্টস', 'বকেয়া', 'শ্রম আদালত', 'চাকরিচ্যুত', 'ছাঁটাই', 'দুর্ঘটনা',
    ],
    excerpt:
      'Section 123 requires wages to be paid within seven working days after the wage period; Section 132 governs recovery of unpaid wages or unlawful deductions before the Labour Court. Section 26 regulates termination notice/compensation, Section 33 provides a worker grievance procedure, and Section 150 covers employer liability for workplace injury compensation.',
    sourceRef: 'Laws of Bangladesh — Act XLII of 2006',
  },
  {
    id: 'crpc-land-145',
    actTitle: 'Code of Criminal Procedure, 1898 & Specific Relief Act, 1877',
    actTitleBn: 'ফৌজদারি কার্যবিধি ১৮৯৮ ও সুনির্দিষ্ট প্রতিকার আইন ১৮৭৭',
    year: 1898,
    section: 'CrPC Section 145 & Specific Relief Act Section 9 (Possession & Land Disputes)',
    allowedSectionTokens: ['145', '9'],
    category: 'Land & Property',
    keywords: [
      'land', 'khatian', 'porcha', 'encroachment', 'possession', 'boundary', 'eviction',
      'homestead', 'dispossessed', 'partition', 'জমি', 'খতিয়ান', 'পর্চা', 'দখল', 'সীমানা', 'ভিটেমাটি', 'উচ্ছেদ', 'বেহাত',
    ],
    excerpt:
      'CrPC Section 145 empowers an Executive Magistrate to intervene where a dispute concerning land or water is likely to cause a breach of the peace. Civil Courts under Section 9 of the Specific Relief Act, 1877 restore possession to persons dispossessed without consent within 6 months.',
    sourceRef: 'Laws of Bangladesh — CrPC 1898 & Act I of 1877',
  },
  {
    id: 'sata-1950-mutation',
    actTitle: 'State Acquisition and Tenancy Act, 1950',
    actTitleBn: 'রাষ্ট্রীয় অধিগ্রহণ ও প্রজাস্বত্ব আইন, ১৯৫০',
    year: 1950,
    section: 'Sections 143 & 144 (Record-of-Rights Maintenance, Khatian & Mutation)',
    allowedSectionTokens: ['143', '144'],
    category: 'Land & Property',
    keywords: [
      'mutation', 'namjari', 'khatian', 'record of rights', 'ac land', 'inheritance land',
      'title deed', 'নামজারি', 'খতিয়ান', 'উত্তরাধিকার', 'ওয়ারিশ', 'দলিল', 'পর্চা',
    ],
    excerpt:
      'Sections 143 and 144 govern updating the record-of-rights (Khatian / নামজারি mutation) through the Assistant Commissioner (Land) following inheritance or transfer, and provide verified land records needed to establish title or inheritance shares in civil or mediation proceedings.',
    sourceRef: 'Laws of Bangladesh — East Bengal Act XXVIII of 1951 (SATA 1950)',
  },
  {
    id: 'crpc-police-gd-fir',
    actTitle: 'Code of Criminal Procedure, 1898 (Police Complaint, FIR & Bail Aid)',
    actTitleBn: 'ফৌজদারি কার্যবিধি, ১৮৯৮ (এজাহার, জিডি ও জামিন)',
    year: 1898,
    section: 'Sections 154, 155 & 496–498 (FIR, Non-Cognizable Report & Bail)',
    allowedSectionTokens: ['154', '155', '496', '497', '498'],
    category: 'Criminal Defense',
    keywords: [
      'police', 'thana', 'gd', 'general diary', 'fir', 'ejahar', 'oc refused', 'bail', 'arrest',
      'criminal', 'থানা', 'পুলিশ', 'জিডি', 'এজাহার', 'মামলা নেয় না', 'জামিন', 'গ্রেপ্তার',
    ],
    excerpt:
      'Section 154 governs recording First Information Reports (FIR / এজাহার) for cognizable offences at the police station, while Section 155 covers non-cognizable reports and magistrate referral. Sections 496–498 govern bail applications where District Legal Aid Panel Lawyers represent indigent accused.',
    sourceRef: 'Laws of Bangladesh — Act V of 1898',
  },
  {
    id: 'crpa-2009-consumer',
    actTitle: 'Consumer Rights Protection Act, 2009 (Act No. XXVI of 2009)',
    actTitleBn: 'ভোক্তা অধিকার সংরক্ষণ আইন, ২০০৯',
    year: 2009,
    section: 'Sections 2, 60 & 76 (Consumer Complaint & Directorate Enforcement)',
    allowedSectionTokens: ['2', '60', '76'],
    category: 'Consumer & Civil',
    keywords: [
      'consumer', 'fraud', 'defective goods', 'overcharging', 'dncrp', 'scam', 'ভোক্তা', 'প্রতারণা', 'পণ্য',
    ],
    excerpt:
      'Protects consumers against deceptive trade practices, adulteration, and failure to deliver paid goods/services; complaints may be filed before the Directorate of National Consumer Rights Protection (DNCRP) within 30 days of cause of action under Section 60.',
    sourceRef: 'Laws of Bangladesh — Act XXVI of 2009',
  },
  {
    id: 'nlaso-adr-mediation',
    actTitle: 'Legal Aid Services (Amendment) & NLASO ADR Guidelines',
    actTitleBn: 'জেলা লিগাল এইড অফিস মধ্যস্থতা (এডিআর) নীতিমালা',
    year: 2015,
    section: 'Pre-Litigation & Post-Filing Mediation by DLAO',
    allowedSectionTokens: [],
    category: 'Mediation & ADR',
    keywords: [
      'mediation', 'adr', 'settlement', 'compromise', 'dlao', 'mediator', 'referral',
      'মধ্যস্থতা', 'আপস', 'সমাধান', 'নিষ্পত্তি', 'এডিআর',
    ],
    excerpt:
      'District Legal Aid Officers (Assistant Judge / Senior Assistant Judge) are empowered to conduct Alternative Dispute Resolution (ADR) pre-litigation mediation. Written settlement agreements signed by both parties carry legal enforceability and avoid multi-year court delays.',
    sourceRef: 'NLASO Bangladesh Operational Mediation Framework',
  },
];

export const LEGAL_CORPUS_KNOWN_GAPS: CorpusCoverageGap[] = [
  {
    topic: 'Exact Numeric NLASO Annual Income Ceilings',
    missingSources: 'Periodic NLASO Statutory Rules / Ministry of Law Gazette Notifications adjusting BDT income thresholds',
    safeFallbackBehavior:
      'Do not state a fixed BDT income cap as verified fact; refer citizen to local DLAO or Helpline 16699 for current income-threshold verification.',
  },
  {
    topic: 'Religious-Law Specific Inheritance Share Fractions',
    missingSources: 'Detailed Hanafi/Shia Faraiz tables, Hindu Succession/Dayabhaga texts, Christian & Buddhist Succession Act, 1925 schedules',
    safeFallbackBehavior:
      'Identify required heirship (Warishan) & mutation documents and defer exact share calculation to a human DLAO Panel Lawyer.',
  },
  {
    topic: 'Local Police General Diary (GD) Regulation Text',
    missingSources: 'Police Regulations of Bengal (PRB) 1943 Rule 377 exact statutory text',
    safeFallbackBehavior:
      'Recommend recording a General Diary at the local Thana or seeking Superintendent of Police / Magistrate assistance via DLAO without fabricating PRB section numbers.',
  },
  {
    topic: 'High Court / Appellate Division Case Precedents',
    missingSources: 'DLR / BLD / ALR reported judicial precedent corpus',
    safeFallbackBehavior:
      'Never fabricate case citations (e.g., DLR volume/page numbers) or claim binding court outcomes.',
  },
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'what', 'under', 'law', 'act', 'legal',
  'aid', 'help', 'please', 'need', 'can', 'how', 'are', 'was', 'not', 'my', 'me', 'in', 'to', 'of', 'is',
  'আমার', 'আমি', 'এবং', 'জন্য', 'থেকে', 'করে', 'হয়', 'না', 'কি', 'কী', 'আছে', 'দিন', 'একটি',
]);

export function retrieveLegalSources(queryText: string, topK = 3): LegalKnowledgeEntry[] {
  const normalized = queryText.toLowerCase();
  const tokens = normalized
    .split(/[\s,।?!.;:()'"/-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  const scored = BD_LEGAL_CORPUS.map((entry) => {
    let score = 0;
    let keywordHits = 0;
    for (const kw of entry.keywords) {
      if (normalized.includes(kw.toLowerCase())) {
        score += 4;
        keywordHits += 1;
      }
    }
    const searchable = `${entry.actTitle} ${entry.actTitleBn} ${entry.section} ${entry.category} ${entry.excerpt}`.toLowerCase();
    let tokenHits = 0;
    for (const tok of tokens) {
      if (searchable.includes(tok)) {
        score += 1;
        tokenHits += 1;
      }
    }
    return { entry, score, keywordHits, tokenHits };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored
    .filter((item) => item.keywordHits >= 1 || item.tokenHits >= 3)
    .slice(0, topK)
    .map((i) => i.entry);
}
