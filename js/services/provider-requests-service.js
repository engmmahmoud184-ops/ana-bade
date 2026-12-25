import { collection, doc, getDocs, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { getDownloadURL, ref, uploadBytesResumable } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-storage.js";
import { db, storage } from "../firebase.js";

export async function submitProviderRequest(data, imageFile = null, onProgress = () => {}) {
  const requestRef = doc(collection(db, "providerRequests"));
  let imageUrl = "";
  let imagePath = "";
  if (imageFile) {
    if (imageFile.type !== "image/webp" || imageFile.size <= 0 || imageFile.size > 512 * 1024) throw new Error("invalid-image");
    onProgress({ stage:"upload", percent:0 });
    imagePath = `provider-images/${requestRef.id}/business.webp`;
    const task = uploadBytesResumable(ref(storage, imagePath), imageFile, { contentType:imageFile.type });
    const unsubscribe = task.on("state_changed", snapshot => {
      onProgress({ stage:"upload", percent:Math.floor(100 * snapshot.bytesTransferred / snapshot.totalBytes) });
    }, () => {});
    let snapshot;
    try {
      snapshot = await task;
    } finally {
      unsubscribe();
    }
    onProgress({ stage:"save" });
    imageUrl = await getDownloadURL(snapshot.ref);
  } else {
    onProgress({ stage:"save" });
  }
  await setDoc(requestRef, {
    name: data.name.trim(), regionId: data.regionId, townId: data.townId,
    categoryId: data.categoryId, specialtyIds: [data.specialtyId],
    phone: data.phone.trim(), whatsapp: data.whatsapp.trim(),
    address: data.address.trim(), googleMapsUrl: data.googleMapsUrl.trim(),
    websiteUrl: data.websiteUrl.trim(), email: data.email.trim().toLowerCase(),
    facebookUrl: data.facebookUrl.trim(), instagramUrl: data.instagramUrl.trim(),
    ...(data.videoUrl ? {videoUrl:data.videoUrl} : {}),
    youtubeUrl: data.youtubeUrl.trim(), tiktokUrl: data.tiktokUrl.trim(),
    referralCode: data.referralCode.trim().toUpperCase(), paymentReference:data.paymentReference, paymentDescription:data.paymentDescription,
    listingYears: 2, paymentStatus: "awaiting_review", description: data.description.trim(),
    providedItems: Array.isArray(data.providedItems) ? data.providedItems.map(item => item.trim()).filter(Boolean).slice(0, 10) : [],
    imageUrl, imagePath,
    status: "pending", source: "website", createdAt: serverTimestamp(),
    ...(data.hasDiscount === true ? { feeUsd:10 } : {}),
  });
  return requestRef;
}

export async function getPendingProviderRequests() {
  const snapshot = await getDocs(collection(db, "providerRequests"));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
    .filter(item => item.status === "pending")
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export async function getAllProviderRequestsAdmin() {
  const snapshot = await getDocs(collection(db, "providerRequests"));
  return snapshot.docs.map(item => ({ id:item.id, ...item.data() }))
    .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
}

export async function approveProviderRequest(requestId, adminUid, billingMode = "paid", amountReceivedUsd = 0) {
  const receivedAmount = Number(amountReceivedUsd);
  if (!Number.isFinite(receivedAmount) || receivedAmount < 0 || receivedAmount > 1000000) throw new Error("قيمة المبلغ المقبوض غير صالحة.");
  const requestRef = doc(db, "providerRequests", requestId);
  const providerRef = doc(collection(db, "providers"));
  await runTransaction(db, async transaction => {
    const snapshot = await transaction.get(requestRef);
    if (!snapshot.exists() || snapshot.data().status !== "pending") throw new Error("الطلب غير موجود أو تمت مراجعته.");
    const data = snapshot.data();
    const listingYears = data.listingYears === 2 ? 2 : 3;
    const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + listingYears);
    transaction.set(providerRef, {
      name:data.name, regionId:data.regionId, townId:data.townId, categoryId:data.categoryId,
      specialtyIds:data.specialtyIds, phone:data.phone, whatsapp:data.whatsapp,
      address:data.address, googleMapsUrl:data.googleMapsUrl || "", referralCode:data.referralCode || "",
      websiteUrl:data.websiteUrl || "", email:data.email || "",
      facebookUrl:data.facebookUrl || "", instagramUrl:data.instagramUrl || "",
      ...(data.videoUrl ? {videoUrl:data.videoUrl} : {}),
      youtubeUrl:data.youtubeUrl || "", tiktokUrl:data.tiktokUrl || "",
      imageUrl:data.imageUrl || "", imagePath:data.imagePath || "",
      description:data.description, providedItems:Array.isArray(data.providedItems) ? data.providedItems : [], isActive:true, isVerified:false, billingMode,
      feeUsd:billingMode === "paid" ? (data.feeUsd ?? 15) : 0, amountReceivedUsd:receivedAmount,
      listingStartAt:serverTimestamp(), listingExpiresAt:Timestamp.fromDate(expiresAt),
      publishedFromRequestId:requestId, createdAt:serverTimestamp()
    });
    transaction.update(requestRef, { status:"approved", paymentStatus:billingMode === "paid" ? "paid" : "waived", amountReceivedUsd:receivedAmount, reviewedAt:serverTimestamp(), reviewedBy:adminUid, providerId:providerRef.id });
  });
  return providerRef.id;
}

export function rejectProviderRequest(requestId, adminUid) {
  return updateDoc(doc(db, "providerRequests", requestId), { status:"rejected", reviewedAt:serverTimestamp(), reviewedBy:adminUid });
}
