import { collection, doc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { createUserWithEmailAndPassword, deleteUser, getAuth } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { db } from "../firebase.js";
import { firebaseConfig } from "../firebase-config.js";

export async function getReferralAccountsAdmin() {
  const [accounts, profiles] = await Promise.all([
    getDocs(collection(db, "referralAccounts")),
    getDocs(collection(db, "referralAdminProfiles"))
  ]);
  const profileData = new Map(profiles.docs.map(item => [item.id, item.data()]));
  return accounts.docs.map(item => ({
    ...item.data(), uid:item.id,
    region:profileData.get(item.id)?.region ?? "",
    notes:profileData.get(item.id)?.notes ?? ""
  }));
}

function referralProfile({ name, region, notes }) {
  const cleanName = String(name ?? "").trim();
  const cleanRegion = String(region ?? "").trim();
  const cleanNotes = String(notes ?? "").trim();
  if (!cleanName || cleanName.length > 100 || cleanRegion.length > 100 || cleanNotes.length > 500) {
    throw new Error("أدخل اسماً صالحاً وتأكد من طول المنطقة والملاحظات.");
  }
  return { name:cleanName, region:cleanRegion, notes:cleanNotes };
}

export async function updateReferralAccountAdmin(uid, changes) {
  const { name, region, notes } = referralProfile(changes);
  const batch = writeBatch(db);
  batch.update(doc(db, "referralAccounts", uid), { name, updatedAt:serverTimestamp() });
  batch.set(doc(db, "referralAdminProfiles", uid), { region, notes });
  await batch.commit();
}
export function saveReferralAccountAdmin({ uid, name, referralCode }) {
  const cleanUid = String(uid || "").trim();
  const cleanCode = String(referralCode || "").trim().toUpperCase();
  if (!cleanUid || !cleanCode) throw new Error("UID ورمز المندوب مطلوبان.");
  return setDoc(doc(db, "referralAccounts", cleanUid), { name:String(name || "").trim(), referralCode:cleanCode, isActive:true, updatedAt:serverTimestamp() }, { merge:true });
}

export function setReferralAccountActiveAdmin(uid, isActive) {
  return updateDoc(doc(db, "referralAccounts", uid), { isActive, updatedAt:serverTimestamp() });
}

export async function createReferralAccountAdmin({ name, referralCode, email, password, region, notes }) {
  const profile = referralProfile({ name, region, notes });
  const cleanCode = String(referralCode || "").trim().toUpperCase();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanCode || !cleanEmail || String(password || "").length < 6) throw new Error("أكمل الاسم والرمز والبريد وكلمة مرور من 6 أحرف على الأقل.");
  const secondaryApp = initializeApp(firebaseConfig, `referral-creator-${Date.now()}`);
  let credential = null;
  try {
    credential = await createUserWithEmailAndPassword(getAuth(secondaryApp), cleanEmail, password);
    const uid = credential.user.uid;
    const batch = writeBatch(db);
    batch.set(doc(db, "referralAccounts", uid), { name:profile.name, referralCode:cleanCode, email:cleanEmail, isActive:true, createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
    batch.set(doc(db, "referralAdminProfiles", uid), { region:profile.region, notes:profile.notes });
    await batch.commit();
    return credential.user.uid;
  } catch (error) {
    if (credential?.user) try { await deleteUser(credential.user); } catch (cleanupError) { console.error("Referral user cleanup failed", cleanupError); }
    throw error;
  } finally { await deleteApp(secondaryApp); }
}
