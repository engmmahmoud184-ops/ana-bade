const {onCall,HttpsError} = require("firebase-functions/v2/https");
const {getFirestore,FieldValue} = require("firebase-admin/firestore");
const {createHash} = require("node:crypto");
const statuses = ["new","contacted","review","accepted","rejected"];
function invalid() { throw new HttpsError("invalid-argument","Invalid application"); }
function digits(s) {
  return s.replace(/[٠-٩۰-۹]/g, d=>String(d.charCodeAt(0)%16));
}
function application(data, year=new Date().getUTCFullYear()) {
  function field(key,min,max) {
    const v=data?.[key];
    if(typeof v!=="string" || v.trim().length<min || v.length>max) invalid();
    return v.trim();
  }
  const birth=digits(field("birth",4,4));
  if(!/^\d{4}$/.test(birth)||+birth<1900||+birth>year) invalid();
  let phone=digits(field("phone",7,26)).replace(/[\s().-]/g,"").replace(/^00/,"+");
  phone=phone.replace(/^\+?9610?(?=\d{7,8}$)/,"+961");
  if(/^0?\d{7,8}$/.test(phone)) phone="+961"+phone.replace(/^0/,"");
  if(!/^\+[1-9]\d{7,14}$/.test(phone)|| (phone.startsWith("+961")&&!/^\+961[1-9]\d{6,7}$/.test(phone))) invalid();
  return {name:field("name",2,100),birth,education:field("education",1,120),
    area:field("area",2,100),phone,note:field("note",0,500),
    source:["whatsapp","facebook","instagram","website"].includes(data.source)?data.source:"direct"};
}
const options={maxInstances:4};
exports.applyForJob=onCall(options,async request=>{
  const item=application(request.data);
  const id=request.data.id;
  if(!/^[a-f0-9]{32}$/.test(id)||typeof id!=="string") invalid();
  const db=getFirestore();
  const ref=db.collection("jobApplications").doc(id);
  const hash=createHash("sha256").update(request.rawRequest.ip||"unknown").digest("hex");
  const limiter=db.collection("jobLimits").doc(hash);
  await db.runTransaction(async tx=>{
    const [existing,limit]=await tx.getAll(ref,limiter);
    if(existing.exists) {
      if(Object.keys(item).some(k=>existing.get(k)!==item[k])) invalid();
      return;
    }
    const now=Date.now();
    const fresh=!limit.exists||now-limit.get("start")>=600000;
    if(!fresh&&limit.get("count")>=15) throw new HttpsError("resource-exhausted","Try later");
    tx.set(limiter,{start:fresh?now:limit.get("start"),count:fresh?1:limit.get("count")+1});
    tx.create(ref,{...item,status:"new",createdAt:FieldValue.serverTimestamp()});
  });
  return {ok:true};
});
exports.manageJobs=onCall(options,async request=>{
  const uid=request.auth?.uid;
  if(!uid) throw new HttpsError("permission-denied","Admin only");
  const db=getFirestore();
  if((await db.collection("admins").doc(uid).get()).get("isActive")!==true)
    throw new HttpsError("permission-denied","Admin only");
  const jobs=db.collection("jobApplications");
  const {action,id,status}=request.data||{};
  if(action==="list") {
    let query=jobs.orderBy("__name__");
    if(request.data.after) query=query.startAfter(request.data.after);
    const page=await query.limit(200).get();
    return {items:page.docs.map(doc=>({...doc.data(),id:doc.id,createdAt:doc.get("createdAt").toMillis()}))};
  }
  if(action!=="status" || !statuses.includes(status)|| !/^[a-f0-9]{32}$/.test(id)) invalid();
  await jobs.doc(id).update({status});
  return {ok:true};
});
exports.application=application;
