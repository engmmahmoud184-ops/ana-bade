import { collection, doc, getDocs, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { db } from "../firebase.js";

export async function getReferralPayoutsAdmin() {
  const snapshot = await getDocs(collection(db, "referralPayouts"));
  return snapshot.docs.map(item => ({ id:item.id, ...item.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}


export const isReferralPayoutPaid = item => !item.requestId || item.status === "paid";

export function saveReferralSettlementAdmin({ requestId, referralCode, amountUsd, note, status, adminUid }) {
  const code = referralCode.trim().toUpperCase();
  if (!requestId || !code || !["paid", "unpaid"].includes(status)
    || !Number.isFinite(amountUsd) || amountUsd < 0 || amountUsd > 1000000
    || Number(amountUsd.toFixed(2)) !== amountUsd || (status === "paid" && amountUsd === 0)) {
    throw new Error("أدخل مبلغاً صحيحاً، أكبر من صفر عند تسجيل المحاسبة.");
  }
  const requestRef = doc(db, "providerRequests", requestId);
  const payoutRef = doc(db, "referralPayouts", "registration-" + requestId);
  return runTransaction(db, async transaction => {
    const request = await transaction.get(requestRef);
    const payout = await transaction.get(payoutRef);
    const registration = request.data();
    if (!registration || String(registration.referralCode || "").trim().toUpperCase() !== code) {
      throw new Error("تغيّر رمز المندوب لهذا التسجيل. حدّث الصفحة وحاول مجدداً.");
    }
    const previous = payout.data();
    if (previous && (previous.requestId !== requestId || previous.referralCode !== code)) {
      throw new Error("هذا التسجيل مرتبط بدفعة لمندوب آخر.");
    }
    transaction.set(payoutRef, {
      requestId, referralCode: code, registrationName: registration.name || "",
      amountUsd, note: String(note || "").trim().slice(0, 300), status, adminUid,
      createdAt: previous?.createdAt || serverTimestamp(),
      paidAt: status === "paid" ? previous?.paidAt || serverTimestamp() : null
    });
  });
}
