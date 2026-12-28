/**
 * Firestore Security Rules Test Suite — "Dirty Dozen" Adversarial Payloads
 * Run against the Firestore Emulator with @firebase/rules-unit-testing.
 */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, writeBatch, collection, query, where, limit, serverTimestamp, Timestamp } from "firebase/firestore";
import fs from "fs";

const ROOM_CODE = "K4M9QP";
const OWNER_UID = "user_owner_1";
const MEMBER_UID = "user_member_2";
const OUTSIDER_UID = "user_outsider_3";

function validRoomPayload(uid: string) {
  return {
    code: ROOM_CODE,
    ownerId: uid,
    title: "Mein Lapbook",
    paper: "#fffdf7",
    guides: true,
    coverMode: "draw",
    coverImageFit: "cover",
    coverDrawing: "",
    coverImage: "",
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function validMemberPayload(uid: string) {
  return {
    uid,
    roomId: ROOM_CODE,
    name: "Anna",
    color: "#7957c8",
    selectedId: "",
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function validElementPayload(uid: string, id = "el-1") {
  return {
    id,
    roomId: ROOM_CODE,
    type: "note",
    order: 0,
    x: 100,
    y: 120,
    w: 180,
    h: 120,
    rotation: 0,
    text: "Notiz",
    secondary: "Inhalt",
    bg: "#ffeab3",
    color: "#3f2e12",
    open: false,
    openPanels: [],
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export async function runDirtyDozenSuite() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: "lapbook-maker-rules-test",
    firestore: {
      rules: fs.readFileSync("firestore.rules", "utf8"),
    },
  });

  try {
    const ownerDb = testEnv.authenticatedContext(OWNER_UID, { email: "owner@example.com", email_verified: true }).firestore();
    const memberDb = testEnv.authenticatedContext(MEMBER_UID, { email: "member@example.com", email_verified: true }).firestore();
    const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID, { email: "outsider@example.com", email_verified: true }).firestore();
    const unverifiedDb = testEnv.authenticatedContext("user_unverified", { email: "u@example.com", email_verified: false }).firestore();

    // Baseline valid atomic room + owner membership creation
    const createBatch = writeBatch(ownerDb);
    createBatch.set(doc(ownerDb, "rooms", ROOM_CODE), validRoomPayload(OWNER_UID));
    createBatch.set(doc(ownerDb, "rooms", ROOM_CODE, "members", OWNER_UID), validMemberPayload(OWNER_UID));
    await assertSucceeds(createBatch.commit());

    // Member joins room
    await assertSucceeds(setDoc(doc(memberDb, "rooms", ROOM_CODE, "members", MEMBER_UID), validMemberPayload(MEMBER_UID)));
    // Owner creates valid element
    await assertSucceeds(setDoc(doc(ownerDb, "rooms", ROOM_CODE, "elements", "el-1"), validElementPayload(OWNER_UID, "el-1")));

    // Anonymous guests may join and edit, but not create rooms
    const guestDb = testEnv.authenticatedContext("guest_1", { firebase: { sign_in_provider: "anonymous" } }).firestore();
    await assertSucceeds(setDoc(doc(guestDb, "rooms", ROOM_CODE, "members", "guest_1"), validMemberPayload("guest_1")));
    await assertSucceeds(setDoc(doc(guestDb, "rooms", ROOM_CODE, "elements", "el-guest"), validElementPayload("guest_1", "el-guest")));
    await assertFails(setDoc(doc(guestDb, "rooms", "ABCDEF"), validRoomPayload("guest_1")));

    // 1. Unverified email bypass
    await assertFails(setDoc(doc(unverifiedDb, "rooms", "ABCDEF"), validRoomPayload("user_unverified")));

    // 2. Room enumeration / scraping
    await assertFails(getDocs(query(collection(ownerDb, "rooms"), limit(10))));

    // 3. Identity spoofing (setting ownerId to someone else)
    const spoofBatch = writeBatch(outsiderDb);
    spoofBatch.set(doc(outsiderDb, "rooms", "ZZZZ22"), validRoomPayload(OWNER_UID));
    spoofBatch.set(doc(outsiderDb, "rooms", "ZZZZ22", "members", OUTSIDER_UID), { ...validMemberPayload(OUTSIDER_UID), roomId: "ZZZZ22" });
    await assertFails(spoofBatch.commit());

    // 4. Orphaned room creation (missing atomic member record)
    await assertFails(setDoc(doc(outsiderDb, "rooms", "BBBB22"), { ...validRoomPayload(OUTSIDER_UID), code: "BBBB22" }));

    // 5. Shadow field injection on update
    await assertFails(
      updateDoc(doc(ownerDb, "rooms", ROOM_CODE), {
        title: "Neu",
        updatedBy: OWNER_UID,
        updatedAt: serverTimestamp(),
        isAdmin: true,
      })
    );

    // 6. Immutable owner hijack
    await assertFails(
      updateDoc(doc(memberDb, "rooms", ROOM_CODE), {
        ownerId: MEMBER_UID,
        updatedBy: MEMBER_UID,
        updatedAt: serverTimestamp(),
      })
    );

    // 7. Non-member subcollection read & write
    await assertFails(getDoc(doc(outsiderDb, "rooms", ROOM_CODE, "elements", "el-1")));
    await assertFails(getDocs(query(collection(outsiderDb, "rooms", ROOM_CODE, "elements"), where("roomId", "==", ROOM_CODE), limit(10))));
    await assertFails(setDoc(doc(outsiderDb, "rooms", ROOM_CODE, "elements", "el-evil"), validElementPayload(OUTSIDER_UID, "el-evil")));

    // 8. Member impersonation & PII injection
    await assertFails(setDoc(doc(memberDb, "rooms", ROOM_CODE, "members", OWNER_UID), validMemberPayload(OWNER_UID)));
    await assertFails(
      updateDoc(doc(memberDb, "rooms", ROOM_CODE, "members", MEMBER_UID), {
        name: "Ben",
        email: "leak@example.com",
        updatedAt: serverTimestamp(),
      })
    );

    // 9. Client timestamp forgery
    await assertFails(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-fake-time"), {
        ...validElementPayload(MEMBER_UID, "el-fake-time"),
        createdAt: Timestamp.fromMillis(1000),
        updatedAt: Timestamp.fromMillis(1000),
      })
    );

    // 10. Resource / ID poisoning (oversized ID & oversized text)
    const longId = "a".repeat(150);
    await assertFails(setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", longId), validElementPayload(MEMBER_UID, longId)));
    await assertFails(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-bigtext"), {
        ...validElementPayload(MEMBER_UID, "el-bigtext"),
        text: "x".repeat(1000),
      })
    );

    // 11. Value poisoning & XSS SVG data URL
    await assertFails(
      updateDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-1"), {
        type: "__proto__",
        updatedBy: MEMBER_UID,
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-xss"), {
        ...validElementPayload(MEMBER_UID, "el-xss"),
        type: "photo",
        image: "data:image/svg+xml;base64,PHN2Zz4=",
        imageFit: "cover",
      })
    );

    // 12. Unbounded array flood (> 12 parts)
    await assertFails(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-flood"), {
        ...validElementPayload(MEMBER_UID, "el-flood"),
        type: "flipflap",
        parts: Array.from({ length: 15 }, (_, i) => `P${i}`),
      })
    );

    // 13. Banner and triangle are normal app element types and must be accepted
    await assertSucceeds(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-banner"), {
        ...validElementPayload(MEMBER_UID, "el-banner"),
        type: "banner",
      })
    );
    await assertSucceeds(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-triangle"), {
        ...validElementPayload(MEMBER_UID, "el-triangle"),
        type: "triangle",
      })
    );

    // 14. A raster data URL with trailing payload after a valid prefix must be rejected
    await assertFails(
      setDoc(doc(memberDb, "rooms", ROOM_CODE, "elements", "el-junk"), {
        ...validElementPayload(MEMBER_UID, "el-junk"),
        type: "photo",
        image: "data:image/png;base64,iVBORw0KGgo=<script>alert(1)</script>",
        imageFit: "cover",
      })
    );
  } finally {
    await testEnv.cleanup();
  }
}
