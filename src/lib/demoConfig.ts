import type { UserRole } from '../types/legalbd.ts';

export interface DemoAccountPreset {
  role: UserRole;
  labelEn: string;
  labelBn: string;
  displayName: string;
  email: string;
  district: string;
}

/**
 * Demo quick-fill presets are strictly disabled in production builds unless
 * explicitly opted in via VITE_ENABLE_DEMO_MODE="true".
 * No shared passwords or automatic staff account creation live in client code.
 */
const metaEnv = typeof import.meta !== 'undefined' && (import.meta as any).env ? (import.meta as any).env : {};
export const IS_DEMO_MODE: boolean =
  Boolean(metaEnv.DEV && metaEnv.VITE_ENABLE_DEMO_MODE !== 'false') ||
  metaEnv.VITE_ENABLE_DEMO_MODE === 'true';

export function getDemoOptionalPassword(): string {
  if (!IS_DEMO_MODE) return '';
  const val = metaEnv.VITE_DEMO_ACCOUNT_PASSWORD;
  return typeof val === 'string' ? val : '';
}

export const DEMO_ACCOUNT_PRESETS: DemoAccountPreset[] = IS_DEMO_MODE
  ? [
      {
        role: 'citizen',
        labelEn: 'Citizen',
        labelBn: 'নাগরিক',
        displayName: 'Amena Begum (Citizen)',
        email: 'citizen@gmail.com',
        district: 'Dhaka',
      },
      {
        role: 'udc',
        labelEn: 'UDC Entrepreneur',
        labelBn: 'ইউডিসি উদ্যোক্তা',
        displayName: 'Tariqul Hasan (UDC Kiosk)',
        email: 'udc@gmail.com',
        district: 'Rajshahi',
      },
      {
        role: 'dlao',
        labelEn: 'DLAO Officer',
        labelBn: 'ডিএলএও কর্মকর্তা',
        displayName: 'Md. Rafiqul Islam (DLAO)',
        email: 'dlao@gmail.com',
        district: 'Dhaka',
      },
      {
        role: 'lawyer',
        labelEn: 'Panel Lawyer',
        labelBn: 'প্যানেল আইনজীবী',
        displayName: 'Adv. Kamrul Hasan (Panel Lawyer)',
        email: 'lawyer@gmail.com',
        district: 'Dhaka',
      },
      {
        role: 'chairman',
        labelEn: 'Chairman',
        labelBn: 'চেয়ারম্যান',
        displayName: 'Hon. District Judge A. Rahman (Chairman)',
        email: 'chairman@gmail.com',
        district: 'Dhaka',
      },
      {
        role: 'case_support',
        labelEn: 'Case Support',
        labelBn: 'কেস সাপোর্ট',
        displayName: 'Nusrat Jahan (Case Support)',
        email: 'case@gmail.com',
        district: 'Dhaka',
      },
      {
        role: 'mediator',
        labelEn: 'ADR Mediator',
        labelBn: 'এডিআর মধ্যস্থতাকারী',
        displayName: 'Barrister Faruque Ahmed (Mediator)',
        email: 'mediator@gmail.com',
        district: 'Sylhet',
      },
      {
        role: 'admin',
        labelEn: 'System Admin',
        labelBn: 'সিস্টেম অ্যাডমিন',
        displayName: 'Super Admin (JurisConnect)',
        email: 'admin@gmail.com',
        district: 'Dhaka',
      },
    ]
  : [];
