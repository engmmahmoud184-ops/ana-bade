const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { createHash } = require("node:crypto");
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Beirut" });
const sources = ["direct","facebook","instagram","google","other"];

function changes(previous, now, source) {
  const day = calendar.format(now);
  const first = previous?.day !== day;
  const visit = first || now - previous.time >= 1800000;
  return {day, counts: {views:1, ...(first && {unique:1}),
    ...(visit && {visits:1, [source]:1})}};
}

const recordVisit = onCall({maxInstances:5}, async ({data}) => {
  if (!/^[a-f0-9]{32}$/.test(String(data?.id)) || typeof data.id !== "string" || !sources.includes(data.source))
    throw new HttpsError("invalid-argument","Invalid visit");
  const db = getFirestore();
  const visitor = db.collection("trafficBrowsers").doc(createHash("sha256").update(data.id).digest("hex"));
  await db.runTransaction(async tx => {
    const previous = (await tx.get(visitor)).data();
    const time = Math.max(Date.now(), previous?.time || 0);
    const {day, counts} = changes(previous,time,data.source);
    tx.set(visitor,{day,time,expiresAt:new Date(time+172800000)});
    tx.set(db.collection("trafficDays").doc(day),
      Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,FieldValue.increment(v)])),{merge:true});
  });
  return true;
});

const trafficReport = onCall({maxInstances:3}, async ({auth}) => {
  const db = getFirestore();
  if (!auth || (await db.collection("admins").doc(auth.uid).get()).data()?.isActive !== true)
    throw new HttpsError("permission-denied","Admins only");
  const today = Date.parse(calendar.format(Date.now())+"T00:00:00Z");
  const days = Array.from({length:30},(_,i)=>new Date(today-i*86400000).toISOString().slice(0,10));
  const collection = db.collection("trafficDays");
  const [docs,first,total] = await Promise.all([
    db.getAll(...days.map(day=>collection.doc(day))),
    collection.orderBy("__name__").limit(1).get(),
    db.doc("publicStats/main").get()
  ]);
  return {start:first.docs[0]?.id ?? null, legacy:total.data()?.visits ?? null,
    days:docs.map(doc=>({day:doc.id,...doc.data()}))};
});
module.exports = {changes,recordVisit,trafficReport};
