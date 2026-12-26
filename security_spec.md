# Security Specification: NOVA AI – My Personal Assistant

## 1. Data Invariants
1. **Strict Private Ownership**: Every document in `/users/{userId}`, `/conversations/{conversationId}`, `/conversations/{conversationId}/messages/{messageId}`, and `/memories/{memoryId}` is accessible solely to the authenticated, email-verified user whose `request.auth.uid` matches the owner field.
2. **PII Isolation**: User email addresses and display names stored in `/users/{userId}` are readable only by `request.auth.uid == userId`. No blanket `allow read: if isSignedIn()` or `allow list` on `/users`.
3. **Master Gate Relational Sync**: Every message in `/conversations/{conversationId}/messages/{messageId}` requires the parent conversation document to exist and have `ownerId == request.auth.uid` on both read and write operations.
4. **Immutability**: `ownerId`, `uid`, `conversationId`, `role`, `createdAt`, and message `content` cannot be mutated after creation.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on creation; `updatedAt` must equal `request.time` on creation and update.
6. **Zero Shadow Fields & Strict Sizing**: All `create` operations enforce `hasAll` + `hasOnly`, all `update` operations enforce `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`, and every string and ID enforces regex and `.size()` limits.
7. **Default Deny**: Catch-all `match /{document=**} { allow read, write: if false; }` is declared first.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read**: User B attempts `get /users/userA`. Must return `PERMISSION_DENIED`.
2. **Profile Listing Enumeration**: Any authenticated user attempts `list /users`. Must return `PERMISSION_DENIED`.
3. **Spoofed Conversation Owner**: User A creates `/conversations/conv1` with `ownerId: "userB"`. Must return `PERMISSION_DENIED`.
4. **Unverified Email Write**: User A with `email_verified: false` creates `/conversations/conv1`. Must return `PERMISSION_DENIED`.
5. **Shadow Field Injection on Conversation**: User A creates `/conversations/conv1` with extra field `isAdmin: true`. Must return `PERMISSION_DENIED`.
6. **Conversation Owner Hijack Update**: User A updates `/conversations/conv1` attempting to change `ownerId` to `"userB"`. Must return `PERMISSION_DENIED`.
7. **Client-Forged Timestamp**: User A creates `/memories/mem1` with `createdAt: Timestamp(2020-01-01)`. Must return `PERMISSION_DENIED`.
8. **Orphaned Message Creation**: User A creates `/conversations/nonexistent/messages/msg1`. Must return `PERMISSION_DENIED`.
9. **Cross-Owner Message Injection**: User B creates `/conversations/userAConv/messages/msg1` with `ownerId: "userB"`. Must return `PERMISSION_DENIED`.
10. **Message Mutation Attack**: User A attempts to `update` an existing message's `content` or `role`. Must return `PERMISSION_DENIED`.
11. **Oversized ID Poisoning**: User A attempts to create `/memories/<150-char-invalid-id!@#>` with invalid characters. Must return `PERMISSION_DENIED`.
12. **Unscoped List Query Scraping**: User B attempts `list /memories` without filtering by `ownerId == userB`. Must return `PERMISSION_DENIED`.
