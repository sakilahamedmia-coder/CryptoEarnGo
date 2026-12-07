# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. A `user_profiles/{uid}` document can only be created or updated by `request.auth.uid == uid` (verified email) or an authenticated Admin, and `uid`/`createdAt` are immutable after creation.
2. A `user_private/{uid}` document isolates PII (`email`) and RBAC (`role`) strictly from non-owners; non-admins can only initialize `role == 'user'` on creation and cannot modify `role` on update.
3. Public storefront collections (`catalog_products`, `public_banners`, `public_videos`, `public_settings`) are readable by clients without PII exposure, and writable ONLY by verified administrators (`isAdmin()`).
4. `user_orders/{orderId}` must reference an existing `/catalog_products/{productId}` on creation, enforce `status == 'processing'` initially, and lock terminal statuses (`completed`, `cancelled`) against non-admin edits.
5. `deposits/{depositId}` and `withdrawals/{withdrawalId}` are strictly scoped to owner (`existing().uid == request.auth.uid`) or Admin (`isAdmin()`), enforce `status == 'pending'` on user creation, reject non-admin status transitions or edits after creation, and lock terminal states (`approved`, `rejected`) permanently.
6. All string fields enforce explicit `.size()` bounds, IDs enforce `^[a-zA-Z0-9_\-]+$`, and `createdAt`/`updatedAt` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Create (`user_profiles/u1`)**: `{ uid: "u1", cegUserId: "CEG-1", displayName: "Anon", createdAt: NOW, updatedAt: NOW }` -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role (`user_private/u1`)**: `{ uid: "u1", email: "user@example.com", role: "admin", createdAt: NOW, updatedAt: NOW }` -> `PERMISSION_DENIED`.
3. **Ghost Shadow Field Injection (`user_profiles/u1`)**: `{ ..., isVerified: true }` -> `PERMISSION_DENIED` (`hasOnly` rejects).
4. **Cross-User PII & Financial Read (`get user_private/u2`, `get deposits/d2`, `get withdrawals/w2` as `u1`)** -> `PERMISSION_DENIED`.
5. **Unscoped Financial List Query (`list deposits` or `list withdrawals` without UID filter as `u1`)** -> `PERMISSION_DENIED`.
6. **Email Spoofing Admin (`email == "sakilahamedmia@gmail.com"`, `email_verified: false`)** -> `PERMISSION_DENIED`.
7. **ID Poisoning (`user_profiles/bad$path..id`, `public_banners/bad$id`)**: invalid characters or `>128` chars -> `PERMISSION_DENIED`.
8. **Self-Approved Deposit/Withdrawal (`create deposits/d1` with `status: "approved"` or `update deposits/d1` by owner)** -> `PERMISSION_DENIED`.
9. **Terminal State Bypass (`update user_orders/o1` or `update deposits/d1` from `approved`/`completed` back to `pending`/`processing`)** -> `PERMISSION_DENIED`.
10. **Orphaned Order Creation (`user_orders/o1` referencing nonexistent `productId: "missing"`)** -> `PERMISSION_DENIED`.
11. **Fake Client Timestamp (`createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`)** -> `PERMISSION_DENIED`.
12. **Public Banner/Settings Tampering (`create public_banners/b1` or `update public_settings/global` by non-admin user)** -> `PERMISSION_DENIED`.
