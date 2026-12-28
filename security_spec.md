# Lapbook Maker Firestore Security Specification

## 1. Data Invariants

1. **Verified Authentication Required**: Creating and deleting a room requires a user with `request.auth.token.email_verified == true`. Everything else requires a signed-in user (anonymous guests included) who joined with the room code.
2. **No Room Enumeration**: Listing `/rooms` is strictly forbidden (`allow list: if false`). Users may only `get` a specific `/rooms/{roomId}` when they know its valid 6-character code (`^[A-Z2-9]{6}$`).
3. **Atomic Room Creation**: Creating `/rooms/{roomId}` requires `ownerId == request.auth.uid`, `code == roomId`, server timestamps (`request.time`), and atomic creation of the owner's `/rooms/{roomId}/members/{uid}` record in the same write batch (`existsAfter`).
4. **Master Gate Membership**: Reading, listing, creating, updating, or deleting `/rooms/{roomId}/elements/{elementId}` and reading/listing `/rooms/{roomId}/members/{memberId}` strictly requires an existing `/rooms/{roomId}/members/{request.auth.uid}` document. Leaving a room (deleting one's own member document) instantaneously revokes all subcollection access.
5. **No Orphaned Records**: Creating a member record requires the parent room to exist after the batch (`existsAfter`). Creating an element requires the parent room and the caller's membership to exist (`exists`).
6. **PII Isolation**: No email, phone number, or address is stored in `/rooms`, `/members`, or `/elements`. Member docs only store `uid`, `roomId`, `name` (<= 24 chars), `color`, `selectedId`, and server timestamps.
7. **Strict Schema & Size Caps**: Every string, array, and document ID is strictly validated for type, regex, and maximum size. No shadow/extra fields are allowed on create or update.
8. **Action-Based Updates & Immutability**: `ownerId`, `code`, `createdAt`, `uid`, `roomId`, `id`, and `createdBy` are strictly immutable after creation. Updates are partitioned into explicit actions with `affectedKeys().hasOnly(...)` and always invoke `isValid[Entity](incoming())`.
9. **Temporal Integrity**: All `createdAt`, `joinedAt`, and `updatedAt` timestamps must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Adversarial Payload / Action | Expected Result |
|---|---------------|-------------|------------------------------|-----------------|
| 1 | **Unverified Email Bypass** | `/rooms/K4M9QP` | Create room with `email_verified: false` | `PERMISSION_DENIED` |
| 2 | **Room Enumeration / Scraping** | `/rooms` | `list` query on `/rooms` collection | `PERMISSION_DENIED` |
| 3 | **Identity Spoofing (Owner)** | `/rooms/K4M9QP` | Create room with `ownerId: "victim-uid"` instead of `request.auth.uid` | `PERMISSION_DENIED` |
| 4 | **Orphaned Room (Missing Atomic Member)** | `/rooms/K4M9QP` | Create room without atomically creating `/rooms/K4M9QP/members/{uid}` | `PERMISSION_DENIED` |
| 5 | **Shadow Field Injection** | `/rooms/K4M9QP` | Update room with whitelisted `title` plus ghost field `isAdmin: true` | `PERMISSION_DENIED` |
| 6 | **Immutable Owner Hijack** | `/rooms/K4M9QP` | Member updates room changing `ownerId` to their own UID | `PERMISSION_DENIED` |
| 7 | **Non-Member Subcollection Read/Write** | `/rooms/K4M9QP/elements/el-1` | Authenticated non-member attempts to read or create an element | `PERMISSION_DENIED` |
| 8 | **Member Impersonation & PII Injection** | `/rooms/K4M9QP/members/victim-uid` | Attacker writes to another user's member doc or injects `email: "a@b.com"` | `PERMISSION_DENIED` |
| 9 | **Client Timestamp Forgery** | `/rooms/K4M9QP/elements/el-1` | Member creates element with backdated client timestamp instead of `request.time` | `PERMISSION_DENIED` |
| 10 | **Resource / ID Poisoning** | `/rooms/K4M9QP/elements/<200-char-id>` | Member creates element with >128-char ID or 1MB `text` string | `PERMISSION_DENIED` |
| 11 | **Value Poisoning & XSS Data URL** | `/rooms/K4M9QP/elements/el-1` | Member updates `type` to `"__proto__"` or `image` to `"data:image/svg+xml;base64,..."` | `PERMISSION_DENIED` |
| 12 | **Unbounded Array Flood** | `/rooms/K4M9QP/elements/el-1` | Member writes `parts` array with 15 entries (exceeding max 12) | `PERMISSION_DENIED` |
