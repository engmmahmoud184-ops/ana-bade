const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");

const fields = ["name","phone","whatsapp","email","regionId","townId","categoryId",
  "specialtyIds","address","description","providedItems","googleMapsUrl","websiteUrl","facebookUrl",
  "instagramUrl","youtubeUrl","tiktokUrl","imageUrl","referralCode"];
const allowed = item => item && ["pending","approved"].includes(item.status);
const denied = () => new HttpsError("permission-denied", "Team access unavailable.");
const validId = id => typeof id === "string" && id.length > 0 && id.length <= 128 && !id.includes("/") && ![".",".."].includes(id);

async function readTeam(db, request) {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated","Sign in first.");
  const { memberId, requestId } = request.data || {};
  const accounts = db.collection("referralAccounts");
  const registrations = db.collection("providerRequests");
  return db.runTransaction(async tx => {
    const leader = (await tx.get(accounts.doc(uid))).data();
    if (leader?.isActive !== true || leader.leaderUid) throw denied();
    if (memberId === undefined && requestId === undefined) {
      const members = await tx.get(accounts.where("leaderUid","==",uid));
      return members.docs.filter(d => d.id !== uid && d.data().isActive === true)
        .map(d => ({id:d.id, name:d.data().name || d.data().referralCode, code:d.data().referralCode}));
    }
    if (!validId(memberId) || memberId === uid) throw denied();
    const member = (await tx.get(accounts.doc(memberId))).data();
    if (member?.isActive !== true || member.leaderUid !== uid) throw denied();
    const code = member.referralCode;
    if (typeof code !== "string" || !code.trim() || code === leader.referralCode) throw denied();
    const owners = await tx.get(accounts.where("referralCode","==",code).limit(2));
    if (owners.size !== 1 || owners.docs[0].id !== memberId) throw denied();
    if (requestId === undefined) {
      const result = await tx.get(registrations.where("referralCode","==",code));
      return result.docs.filter(d => allowed(d.data())).map(d => {
        const item = d.data();
        return {id:d.id, name:item.name || "", status:item.status, createdAt:item.createdAt?.toMillis() || null};
      }).sort((a,b) => b.createdAt - a.createdAt);
    }
    if (!validId(requestId)) throw denied();
    const item = (await tx.get(registrations.doc(requestId))).data();
    if (!allowed(item) || item.referralCode !== code) throw denied();
    const details = {createdAt:item.createdAt?.toMillis() || null, status:item.status};
    for (const key of fields) if (item[key] != null) details[key] = item[key];
    return details;
  }, {readOnly:true});
}

exports.readTeam = readTeam;
exports.teamCustomers = onCall({maxInstances:5}, request => readTeam(getFirestore(),request));
