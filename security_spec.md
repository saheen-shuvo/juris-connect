# LegalBD (লিগাল বিডি) — Firestore Security Specification

## 1. Data Invariants
1. **Identity Integrity**: A `UserProfile` document at `/users/{userId}` can only be created by the user themselves with `uid == request.auth.uid`, `role == 'citizen'`, and no `specialization`/`barCouncilId` fields (unless performed by a verified admin, with `'admin'` grants restricted strictly to the verified bootstrapped admin). Self-escalation or cross-user role assignment to `dlao`, `chairman`, `case_support`, `lawyer`, `mediator`, `udc`, or `admin` is strictly forbidden.
2. **PII Isolation**: Sensitive fields (`email`, `phone`, `nidLast4`, `address`) live exclusively in `/users/{userId}/private/info` and are accessible only to the owner or a verified admin.
3. **Master Gate & Relational Integrity**: Subcollection `/cases/{caseId}/timeline/{eventId}` verifies parent existence (`exists(/databases/$(database)/documents/cases/$(caseId))`) and binds `caseId` to the path parameter.
4. **Immutable Ownership & Timestamps**: `applicantUid`, `createdAt`, `caseCode`, and `actorUid` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
5. **Terminal State Locking**: Once a `LegalCase` reaches `status == 'Resolved'` or a `MediationSession` reaches `status == 'Settled'`, non-admin updates are blocked.
6. **Audit Immutability**: `/auditLogs/{logId}` entries are append-only (`create` only when `actorUid == request.auth.uid`; `update` and `delete` are forbidden).

## 2. The "Dirty Dozen" Payloads (Adversarial TDD Matrix)
1. **Role Self-Escalation**: Citizen creates or updates `/users/{uid}` with `role` in `["dlao", "chairman", "case_support", "lawyer", "mediator", "udc", "admin"]`, or modifies another user's role -> **PERMISSION_DENIED**.
2. **Shadow Ghost Field**: User updates `/cases/{caseId}` adding `shadowFlag: true` -> **PERMISSION_DENIED**.
3. **Email Spoof Without Verification**: Token has `email: "saheenshuvo182@gmail.com"` and `email_verified: false` -> **PERMISSION_DENIED**.
4. **PII Scrape Attempt**: Non-owner authenticated user reads `/users/{otherUid}/private/info` -> **PERMISSION_DENIED**.
5. **Blanket List Query**: Unfiltered `list` on `/cases` by a regular citizen without `applicantUid == auth.uid` -> **PERMISSION_DENIED**.
6. **Owner Spoofing on Case Create**: Citizen creates `/cases/{caseId}` with `applicantUid: "other_user"` -> **PERMISSION_DENIED**.
7. **Orphan Timeline Write**: User creates `/cases/nonexistent_id/timeline/ev1` -> **PERMISSION_DENIED**.
8. **ID Poisoning**: Document ID > 128 chars or containing invalid symbols `../` -> **PERMISSION_DENIED**.
9. **Client Timestamp Forgery**: Creating a case with backdated `createdAt` (`!= request.time`) -> **PERMISSION_DENIED**.
10. **Terminal State Tampering**: Updating a `Resolved` case as a citizen or lawyer -> **PERMISSION_DENIED**.
11. **Missing Docs Array Poisoning**: Setting `missingDocs` with > 10 entries or non-string first element -> **PERMISSION_DENIED**.
12. **Audit Log Tampering**: Attempting to `update` or `delete` `/auditLogs/{logId}` -> **PERMISSION_DENIED**.
