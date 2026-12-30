import { collection, doc, getDocs, serverTimestamp, getDocFromServer, runTransaction, query, where, getDocsFromServer } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-app.js";
import { createUserWithEmailAndPassword, deleteUser, getAuth } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { auth } from "../auth.js";
import { db } from "../firebase.js";
import { firebaseConfig } from "../firebase-config.js";

export async function getReferralAccountsAdmin() {
  const [accounts, profiles] = await Promise.all([
    getDocs(collection(db, "referralAccounts")),
    getDocs(collection(db, "referralAdminProfiles"))
  ]);
  const profileData = new Map(profiles.docs.map(item => [item.id, item.data()]));
  return accounts.docs.map(item => ({
    ...item.data(), uid:item.id, leaderUid:item.data().leaderUid || "",
    commissions:profileData.get(item.id)?.commissions ?? null,
    region:profileData.get(item.id)?.region ?? "",
    whishPhone:profileData.get(item.id)?.whishPhone ?? "",
    notes:profileData.get(item.id)?.notes ?? ""
  }));
}

function referralProfile({ name, region, notes, whishPhone }) {
  const phone = String(whishPhone ?? "").replace(/[٠-٩]/g, d => String(d.charCodeAt(0)-1632)).replace(/[\s()-]/g,"");
  if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) throw new Error("تحقّق من رقم Whish Money. أدخل 7 إلى 15 رقماً.");
  const cleanName = String(name ?? "").trim();
  const cleanRegion = String(region ?? "").trim();
  const cleanNotes = String(notes ?? "").trim();
  if (!cleanName || cleanName.length > 100 || cleanRegion.length > 100 || cleanNotes.length > 500) {
    throw new Error("أدخل اسماً صالحاً وتأكد من طول المنطقة والملاحظات.");
  }
  return { name:cleanName, region:cleanRegion, notes:cleanNotes, whishPhone:phone };
}

// An empty leaderUid (including legacy accounts) means team leader.
// Keep the count on the leader so concurrent assignments and demotions conflict.
async function saveProfile(uid, profile, assignment, newAccount = null) {
  const ref = id => doc(db, "referralAccounts", id);
  const leaderUid = assignment.leaderUid || "";
  return runTransaction(db, async tx => {
    const account = (await tx.get(ref(uid))).data();
    if (account?.archivedAt) throw new Error("تمت أرشفة المندوب. حدّث الصفحة.");
    if (newAccount ? account : !account) throw new Error("تغيّر الحساب. حدّث الصفحة.");
    const previous = account?.leaderUid || "";
    if (previous !== (assignment.previousLeaderUid || "")) throw new Error("تغيّر الفريق. حدّث الصفحة قبل الحفظ.");
    if (leaderUid && (leaderUid === uid || account?.memberCount > 0)) {
      throw new Error("انقل أعضاء الفريق أولاً، ولا يمكن ربط المندوب بنفسه.");
    }
    if (previous !== leaderUid) {
      const next = leaderUid && (await tx.get(ref(leaderUid))).data();
      const old = previous && (await tx.get(ref(previous))).data();
      if (leaderUid && (next?.isActive !== true || next.leaderUid)) {
        throw new Error("اختر قائد فريق مفعّلاً.");
      }
      if (previous && !(old?.memberCount > 0)) throw new Error("تعذّر التحقق من الفريق السابق.");
      if (previous) tx.update(ref(previous), {memberCount:old.memberCount - 1});
      if (leaderUid) tx.update(ref(leaderUid), {memberCount:(next.memberCount || 0) + 1});
    }
    const data = {name:profile.name, leaderUid, updatedAt:serverTimestamp()};
    if (newAccount) tx.set(ref(uid), {...newAccount, ...data, createdAt:serverTimestamp()});
    else tx.update(ref(uid), data);
    const privateData = {region:profile.region, notes:profile.notes};
    if (assignment.whishPhone !== undefined) privateData.whishPhone = profile.whishPhone;
    if (assignment.commissions) privateData.commissions = assignment.commissions;
    tx.set(doc(db, "referralAdminProfiles", uid), privateData, {merge:true});
  });
}

export async function updateReferralAccountAdmin(uid, changes) {
  const profile = referralProfile(changes);
  await saveProfile(uid, profile, changes);
  return profile;
}

export function setReferralAccountActiveAdmin(uid, isActive) {
  const ref = doc(db, "referralAccounts", uid);
  return runTransaction(db, async tx => {
    const account = (await tx.get(ref)).data();
    if (!account || account.archivedAt) throw new Error("الحساب غير متاح.");
    tx.update(ref, {isActive, updatedAt:serverTimestamp()});
  });
}

export async function archiveReferralAccountAdmin({uid, referralCode, leaderUid}) {
  const accounts = collection(db, "referralAccounts");
  const members = await getDocsFromServer(query(accounts, where("leaderUid", "==", uid)));
  if (!members.empty) throw new Error("انقل أعضاء الفريق قبل أرشفة القائد.");
  const ref = doc(accounts, uid);
  return runTransaction(db, async tx => {
    const account = (await tx.get(ref)).data();
    if (!account || account.archivedAt || account.referralCode !== referralCode ||
        (account.leaderUid || "") !== leaderUid || account.memberCount > 0)
      throw new Error("تغيّر الحساب أو الفريق. حدّث الصفحة.");
    if (leaderUid) {
      const parent = doc(accounts, leaderUid);
      const leader = (await tx.get(parent)).data();
      if (!(leader?.memberCount > 0)) throw new Error("تعذّر التحقق من عدد أعضاء الفريق.");
      tx.update(parent, {memberCount:leader.memberCount - 1});
    }
    tx.update(ref, {isActive:false, leaderUid:"", previousLeaderUid:leaderUid,
      archivedAt:serverTimestamp(), archivedBy:auth.currentUser.uid, updatedAt:serverTimestamp()});
  });
}

export function restoreReferralAccountAdmin({uid, referralCode, archivedAt}) {
  const ref = doc(db, "referralAccounts", uid);
  return runTransaction(db, async tx => {
    const account = (await tx.get(ref)).data();
    if (!account?.archivedAt || !account.archivedAt.isEqual(archivedAt) || account.referralCode !== referralCode)
      throw new Error("تغيّر الحساب. حدّث الصفحة.");
    const previous = account.previousLeaderUid;
    let leaderUid = "";
    if (previous && previous !== uid) {
      const parent = doc(db, "referralAccounts", previous);
      const leader = (await tx.get(parent)).data();
      if (leader?.isActive && !leader.archivedAt && !leader.leaderUid) {
        leaderUid = previous;
        tx.update(parent, {memberCount:(leader.memberCount || 0) + 1});
      }
    }
    tx.update(ref, {isActive:false, leaderUid, archivedAt:null, archivedBy:null,
      restoredAt:serverTimestamp(), restoredBy:auth.currentUser.uid, updatedAt:serverTimestamp()});
    return Boolean(previous && !leaderUid);
  });
}

export async function createReferralAccountAdmin({ name, referralCode, email, password, region, notes, whishPhone, commissions, leaderUid = "" }) {
  const profile = referralProfile({ name, region, notes, whishPhone });
  const cleanCode = String(referralCode || "").trim().toUpperCase();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanCode || !cleanEmail || String(password || "").length < 6) throw new Error("أكمل الاسم والرمز والبريد وكلمة مرور من 6 أحرف على الأقل.");
  const adminUid = auth.currentUser?.uid;
  if (!adminUid || (await getDocFromServer(doc(db, "admins", adminUid))).data()?.isActive !== true) {
    throw new Error("إنشاء المندوبين متاح للإدارة فقط.");
  }
  const secondaryApp = initializeApp(firebaseConfig, `referral-creator-${Date.now()}`);
  let credential = null;
  try {
    credential = await createUserWithEmailAndPassword(getAuth(secondaryApp), cleanEmail, password);
    const uid = credential.user.uid;
    await saveProfile(uid, profile, {leaderUid, commissions, whishPhone}, {referralCode:cleanCode, email:cleanEmail, isActive:true});
    return credential.user.uid;
  } catch (error) {
    if (credential?.user) try { await deleteUser(credential.user); } catch (cleanupError) { console.error("Referral user cleanup failed", cleanupError); }
    throw error;
  } finally { await deleteApp(secondaryApp); }
}
