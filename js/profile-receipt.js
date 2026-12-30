export async function saveProfileReceipt(tx, providerRef, requestRef, previous, changes, timestamp) {
  const amount = changes.amountReceivedUsd;
  if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(Math.round(amount * 100)) ||
      Math.round(amount * 100) / 100 !== amount) {
    throw new Error("أدخل مبلغاً صالحاً حتى منزلتين عشريتين.");
  }
  const provider = (await tx.get(providerRef)).data();
  const request = (await tx.get(requestRef)).data();
  if (!provider || provider.publishedFromRequestId !== requestRef.id ||
      request?.status !== "approved" || request.providerId !== providerRef.id) {
    throw new Error("تعذّر تأكيد ارتباط البروفايل بطلب مقبول. راجع الطلب قبل تسجيل القبض.");
  }
  if (Number(provider.amountReceivedUsd ?? 0) !== previous ||
      Number(request.amountReceivedUsd ?? 0) !== previous ||
      request.paymentStatus !== (previous > 0 ? "paid" : "waived")) {
    throw new Error("المبلغ تغيّر أو لا يطابق سجل المقبوضات. حدّث الصفحة وراجع الطلب.");
  }
  const code = value => String(value || "").trim().toUpperCase();
  if (code(changes.referralCode) !== code(request.referralCode)) {
    throw new Error("رمز المندوب لا يطابق طلب التسجيل. راجع الرمز قبل تعديل القبض.");
  }
  const paid = amount > 0;
  tx.update(requestRef, {
    amountReceivedUsd: amount, paymentStatus: paid ? "paid" : "waived", paymentUpdatedAt: timestamp
  });
  const billing = { billingMode: paid ? "paid" : "campaign", feeUsd: paid ? (request.feeUsd ?? 15) : 0 };
  tx.update(providerRef, { ...changes, ...billing, updatedAt: timestamp });
  return billing;
}
