import type { UserRole } from '../../types/legalbd';

export interface NavItem {
  id: string;
  labelEn: string;
  labelBn: string;
  iconName: string;
}

export function getNavItemsForRole(role: UserRole | undefined): NavItem[] {
  switch (role) {
    case 'citizen':
      return [
        { id: 'citizen', labelEn: 'Citizen Portal & Cases', labelBn: 'নাগরিক পোর্টাল ও মামলা', iconName: 'FileText' },
        { id: 'ai', labelEn: 'AI Legal Assistant', labelBn: 'এআই আইনি সহায়তা', iconName: 'Sparkles' },
      ];
    case 'udc':
      return [
        { id: 'citizen', labelEn: 'UDC Walk-In Intake', labelBn: 'ইউডিসি ওয়াক-ইন ইনটেক', iconName: 'UserPlus' },
        { id: 'dlao', labelEn: 'Filed Cases Register', labelBn: 'দাখিলকৃত মামলার তালিকা', iconName: 'ListChecks' },
        { id: 'ai', labelEn: 'AI Document Assistant', labelBn: 'এআই ডকুমেন্ট সহকারী', iconName: 'Sparkles' },
      ];
    case 'dlao':
      return [
        { id: 'dlao', labelEn: 'DLAO Case Desk', labelBn: 'জেলা লিগাল এইড ডেস্ক', iconName: 'ShieldCheck' },
        { id: 'mediation', labelEn: 'Mediation & Referrals', labelBn: 'মধ্যস্থতা ও রেফারেল', iconName: 'ArrowRightLeft' },
        { id: 'ai', labelEn: 'AI Officer Copilot', labelBn: 'এআই অফিসার কপিলট', iconName: 'Sparkles' },
      ];
    case 'lawyer':
      return [
        { id: 'dlao', labelEn: 'Assigned Briefs Desk', labelBn: 'অর্পিত মামলা ও ব্রিফ', iconName: 'FileText' },
        { id: 'mediation', labelEn: 'Mediation Hearings', labelBn: 'মধ্যস্থতা শুনানি', iconName: 'ArrowRightLeft' },
        { id: 'ai', labelEn: 'Legal AI Support', labelBn: 'আইনি এআই সহায়তা', iconName: 'Sparkles' },
      ];
    case 'chairman':
      return [
        { id: 'supervisory', labelEn: 'Committee Supervisory Console', labelBn: 'কমিটি তদারকি কনসোল', iconName: 'ShieldCheck' },
        { id: 'dlao', labelEn: 'District Cases Review', labelBn: 'জেলা মামলা পর্যালোচনা', iconName: 'ListChecks' },
        { id: 'mediation', labelEn: 'ADR & Referrals', labelBn: 'এডিআর ও রেফারেল', iconName: 'ArrowRightLeft' },
        { id: 'ai', labelEn: 'AI Intelligence', labelBn: 'এআই ইন্টেলিজেন্স', iconName: 'Sparkles' },
      ];
    case 'case_support':
      return [
        { id: 'dlao', labelEn: 'Case Operations Desk', labelBn: 'মামলা অপারেশন ডেস্ক', iconName: 'ListChecks' },
        { id: 'mediation', labelEn: 'Mediation Support', labelBn: 'মধ্যস্থতা সহায়তা', iconName: 'ArrowRightLeft' },
        { id: 'supervisory', labelEn: 'Audit & Records', labelBn: 'অডিট ও রেকর্ড', iconName: 'ShieldCheck' },
        { id: 'ai', labelEn: 'AI Assistant', labelBn: 'এআই সহকারী', iconName: 'Sparkles' },
      ];
    case 'mediator':
      return [
        { id: 'mediation', labelEn: 'Mediation & ADR Sessions', labelBn: 'মধ্যস্থতা ও এডিআর সেশন', iconName: 'ArrowRightLeft' },
        { id: 'ai', labelEn: 'AI Settlement Assistant', labelBn: 'এআই মীমাংসা সহকারী', iconName: 'Sparkles' },
      ];
    case 'admin':
      return [
        { id: 'supervisory', labelEn: 'Admin & RBAC Console', labelBn: 'অ্যাডমিন ও আরবিএসি কনসোল', iconName: 'ShieldCheck' },
        { id: 'dlao', labelEn: 'District DLAO Desk', labelBn: 'জেলা ডিএলএও ডেস্ক', iconName: 'ListChecks' },
        { id: 'mediation', labelEn: 'Mediation Oversight', labelBn: 'মধ্যস্থতা তদারকি', iconName: 'ArrowRightLeft' },
        { id: 'ai', labelEn: 'AI Console & Eval', labelBn: 'এআই কনসোল ও মূল্যায়ন', iconName: 'Sparkles' },
      ];
    default:
      return [
        { id: 'citizen', labelEn: 'Citizen Portal', labelBn: 'নাগরিক পোর্টাল', iconName: 'FileText' },
        { id: 'ai', labelEn: 'AI Legal Assistant', labelBn: 'এআই আইনি সহায়তা', iconName: 'Sparkles' },
      ];
  }
}
