/**
 * Phase 0 Security Specification Test Vectors for firestore.rules.
 * Documents and validates all 12 Dirty Dozen adversarial cases against the Eight Pillars.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  enforcedByRule: string;
  payload: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated profile create',
    collection: 'user_profiles/attacker1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isVerifiedUser() && isOwner(uid)',
    payload: { uid: 'attacker1', cegUserId: 'CEG-999999', displayName: 'Anon' }
  },
  {
    id: 2,
    name: 'Self-assigned admin role escalation',
    collection: 'user_private/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "incoming().role == 'user' || isAdmin()",
    payload: { uid: 'user1', email: 'user1@example.com', role: 'admin' }
  },
  {
    id: 3,
    name: 'Shadow ghost field injection (isVerified)',
    collection: 'user_profiles/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "data.keys().hasOnly(['uid', 'cegUserId', 'displayName', 'photoURL', 'country', 'createdAt', 'updatedAt'])",
    payload: { uid: 'user1', cegUserId: 'CEG-111111', displayName: 'User 1', isVerified: true }
  },
  {
    id: 4,
    name: 'Cross-user PII read',
    collection: 'user_private/victimUid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isOwner(uid) || isAdmin()',
    payload: { requesterUid: 'attackerUid' }
  },
  {
    id: 5,
    name: 'Unscoped user_private list query',
    collection: 'user_private',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'isAdmin() || (isVerifiedUser() && existing().uid == request.auth.uid)',
    payload: { query: 'all' }
  },
  {
    id: 6,
    name: 'Unverified email spoofing admin email',
    collection: 'catalog_products/prod1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'request.auth.token.email_verified == true',
    payload: { email: 'sakilahamedmia@gmail.com', email_verified: false }
  },
  {
    id: 7,
    name: 'Path variable ID poisoning',
    collection: 'user_profiles/invalid$id..123',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "id.matches('^[a-zA-Z0-9_\\\\-]+$')",
    payload: { uid: 'invalid$id..123' }
  },
  {
    id: 8,
    name: 'Immutable createdAt tampering on update',
    collection: 'user_profiles/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == existing().createdAt',
    payload: { createdAt: '2020-01-01T00:00:00Z' }
  },
  {
    id: 9,
    name: 'Terminal order state reopen by buyer',
    collection: 'user_orders/ord1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: "existing().status == 'processing' || isAdmin()",
    payload: { status: 'processing' }
  },
  {
    id: 10,
    name: 'Orphaned order creation for missing product',
    collection: 'user_orders/ordMissing',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'exists(/databases/$(database)/documents/catalog_products/$(incoming().productId))',
    payload: { id: 'ordMissing', uid: 'user1', productId: 'nonexistent', status: 'processing', quantity: 1 }
  },
  {
    id: 11,
    name: 'Client-forged createdAt timestamp',
    collection: 'user_profiles/user1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'incoming().createdAt == request.time',
    payload: { createdAt: '1999-12-31T23:59:59Z' }
  },
  {
    id: 12,
    name: 'Value poisoning with oversized displayName',
    collection: 'user_profiles/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    enforcedByRule: 'data.displayName is string && data.displayName.size() >= 1 && data.displayName.size() <= 80',
    payload: { displayName: 'A'.repeat(500) }
  }
];
