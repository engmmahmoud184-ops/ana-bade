const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { HttpsError, onCall } = require("firebase-functions/v2/https");

initializeApp();
const searchIndex = require("./search-index");
exports.indexProviders = searchIndex.watch("providers");
exports.indexRegions = searchIndex.watch("regions");
exports.indexTowns = searchIndex.watch("towns");
exports.indexCategories = searchIndex.watch("categories");
exports.indexSpecialties = searchIndex.watch("specialties");
exports.shareProvider = require("./profile-sharing").shareProvider;

exports.checkRegistrationDiscount = onCall({ maxInstances:5 }, async request => {
  const code = typeof request.data?.code === "string" ? request.data.code.trim().toUpperCase() : "";
  if (!code || code.length > 40) return { eligible:false };
  const matches = await getFirestore().collection("referralAccounts").where("referralCode", "==", code).get();
  return { eligible:matches.docs.some(snapshot => snapshot.data().isActive === true) };
});

exports.setReferralPassword = onCall(async request => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const db = getFirestore();
  const admin = await db.collection("admins").doc(request.auth.uid).get();
  if (admin.data()?.isActive !== true) throw new HttpsError("permission-denied", "Administrator access is required.");

  const { uid, password } = request.data || {};
  if (typeof uid !== "string" || !uid || uid.length > 128 || uid.includes("/") || uid === "." || uid === ".."
    || typeof password !== "string" || password.length < 8 || password.length > 128 || password.trim().length < 8) {
    throw new HttpsError("invalid-argument", "Enter a password of 8 to 128 characters.");
  }

  const [referral, targetAdmin] = await db.getAll(
    db.collection("referralAccounts").doc(uid),
    db.collection("admins").doc(uid)
  );
  if (targetAdmin.exists || uid === request.auth.uid) {
    throw new HttpsError("permission-denied", "This action is restricted to referral accounts.");
  }
  if (!referral.exists) throw new HttpsError("not-found", "Referral account not found.");

  try {
    await getAuth().updateUser(uid, { password });
  } catch (error) {
    if (error.code === "auth/user-not-found") throw new HttpsError("not-found", "Referral login not found.");
    if (error.code === "auth/invalid-password") throw new HttpsError("invalid-argument", "Invalid password.");
    throw new HttpsError("internal", "Unable to update the referral password.");
  }
  return { updated: true };
});
exports.teamCustomers = require("./team-customers").teamCustomers;
const activity = require("./business-activity");
exports.recordBusinessActivity = activity.recordBusinessActivity;
exports.businessReport = activity.businessReport;
exports.recordVisit = require("./traffic").recordVisit;
exports.trafficReport = require("./traffic").trafficReport;
const jobs = require("./jobs");
exports.applyForJob = jobs.applyForJob;
exports.manageJobs = jobs.manageJobs;
