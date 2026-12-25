const {onRequest,onCall,HttpsError} = require("firebase-functions/v2/https");
const {getFirestore,FieldValue} = require("firebase-admin/firestore");

const calendar = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Beirut"});
const metrics = ["impressions","profiles","whatsapp","calls","maps"];
const origins = ["https://anabadde.com","https://www.anabadde.com","https://anabade.web.app","https://anabade.firebaseapp.com"];

function parseBatch(body) {
  if (typeof body !== "string" || body.length > 5000) return null;
  let data;
  try {data = JSON.parse(body);} catch {return null;}
  if (!Array.isArray(data) || !data.length || data.length > 25) return null;
  const rows = new Map();
  for (const pair of data) {
    if (!Array.isArray(pair) || pair.length !== 2) return null;
    const [id,key] = pair;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id) || !metrics.includes(key)) return null;
    if (!rows.has(id)) rows.set(id,new Set());
    rows.get(id).add(key);
  }
  return rows;
}

async function record(db,rows,now) {
  const day = calendar.format(now);
  const providers = await db.getAll(...Array.from(rows.keys(),id=>db.collection("providers").doc(id)),
    {fieldMask:["isActive","listingExpiresAt"]});
  const batch = db.batch();
  let writes = 0;
  for (const doc of providers) {
    const p = doc.data();
    if (!p?.isActive || (p.listingExpiresAt && p.listingExpiresAt.toMillis() <= now)) continue;
    const ref = db.collection("businessDays").doc(day+"_"+doc.id);
    const counts = Object.fromEntries([...rows.get(doc.id)].map(key=>[key,FieldValue.increment(1)]));
    batch.set(ref,{day,providerId:doc.id,...counts},{merge:true});
    writes++;
  }
  if (writes) await batch.commit();
}

const recordBusinessActivity = onRequest({maxInstances:3,cors:origins},async (req,res)=>{
  if (req.method !== "POST" || !origins.includes(req.headers.origin)) return res.sendStatus(403);
  const rows = parseBatch(req.body);
  if (!rows) return res.sendStatus(400);
  await record(getFirestore(),rows,Date.now());
  res.status(204).end();
});

async function report(db,request,now=Date.now()) {
  const uid = request.auth?.uid;
  if (!uid || (await db.collection("admins").doc(uid).get()).data()?.isActive !== true)
    throw new HttpsError("permission-denied","Admins only");
  const days = request.data?.days;
  if (![1,7,30,90,0].includes(days)) throw new HttpsError("invalid-argument","Invalid range");
  const today = calendar.format(now);
  const since = days ? new Date(Date.parse(today)-(days-1)*86400000).toISOString().slice(0,10) : "";
  const daily = db.collection("businessDays");
  const [providers,stats,first,towns] = await Promise.all([
    db.collection("providers").select("name","townId").get(),
    daily.where("day",">=",since).where("day","<=",today).get(),
    daily.orderBy("day").limit(1).get(),
    db.collection("towns").select("nameAr","nameEn").get()
  ]);
  const names = new Map(towns.docs.map(t=>[t.id,t.data().nameAr || t.data().nameEn]));
  const totals = new Map(providers.docs.map(p=>[p.id,{id:p.id,name:p.data().name || p.id,town:names.get(p.data().townId) || p.data().townId || "",
    ...Object.fromEntries(metrics.map(k=>[k,0]))}]));
  for (const doc of stats.docs) {
    const d = doc.data(), row = totals.get(d.providerId);
    if (row) for (const key of metrics) row[key] += d[key] || 0;
  }
  return {rows:[...totals.values()],first:first.docs[0]?.data().day || "",today,since};
}
const businessReport = onCall({maxInstances:3},req=>report(getFirestore(),req));
module.exports = {recordBusinessActivity,businessReport,parseBatch,record,report};
