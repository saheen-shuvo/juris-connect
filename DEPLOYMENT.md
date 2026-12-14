# JurisConnect — Vercel Production Deployment Guide

This guide details how to securely configure and deploy **JurisConnect** to **Vercel** with **Firebase Authentication**, **Firestore (named database)**, and **Google Gemini AI**.

---

## 1. Project & Database Identifiers
- **Firebase Project ID**: `jurisconnect-4abc0` (or your configured Firebase project ID)
- **Named Firestore Database ID**: `ai-studio-6409f6f3-54c9-461e-b567-8867d54369c6`
- **Hosting Target**: Vercel (Serverless Node.js functions + Static Vite SPA)

---

## 2. Environment Variables Configuration (Vercel Project Settings)

In your Vercel Project Dashboard (`Settings > Environment Variables`), configure the following variables across **Production**, **Preview**, and **Development** environments:

### A. Server-Only Secrets (Never prefix with `VITE_`)
- `GEMINI_API_KEY`: Your Google Gemini API key.
- `APP_URL`: The production URL of your app (e.g. `https://your-domain.vercel.app`).
- `FIREBASE_SERVICE_ACCOUNT_KEY`: The complete JSON string of your Firebase service account private key (downloaded from Firebase Console > Project Settings > Service Accounts > Generate New Private Key). Ensure newline characters are preserved or formatted as `\n`.
- `UPSTASH_REDIS_REST_URL`: Your Upstash Redis REST URL (required for distributed rate limiting in production).
- `UPSTASH_REDIS_REST_TOKEN`: Your Upstash Redis REST token (required for distributed rate limiting in production).

### B. Client-Side Firebase Configuration (`VITE_` prefix)
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_FIRESTORE_DATABASE_ID` (`ai-studio-6409f6f3-54c9-461e-b567-8867d54369c6`)
- `VITE_ADMIN_EMAIL`
- `VITE_ENABLE_DEMO_MODE` (`false` in production)

---

## 3. Firebase Console Configuration Steps

1. **Named Firestore Database**:
   - Ensure Firestore is provisioned in Native Mode and the database instance matches `ai-studio-6409f6f3-54c9-461e-b567-8867d54369c6`.
2. **Authentication Authorized Domains**:
   - Go to `Firebase Console > Authentication > Settings > Authorized Domains`.
   - Add your Vercel deployment domain (e.g. `your-project.vercel.app` or custom domain) to ensure Google and email authentication popups/redirects succeed.
3. **Security Rules**:
   - Deploy `firestore.rules` and `storage.rules` to your Firebase project using Firebase CLI or the Firebase Console.

---

## 4. Redeployment
Whenever environment variables are added or updated in Vercel Project Settings, trigger a new deployment (`Vercel Dashboard > Deployments > Redeploy`) to bake the changes into the serverless functions and client bundles.
