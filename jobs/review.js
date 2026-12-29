import {app} from "/js/firebase.js";
import {getAuth,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import {call} from "./api.js";
const el=id=>document.getElementById(id);
const labels={new:"جديد",contacted:"تم التواصل",review:"قيد التقييم",accepted:"مقبول",rejected:"مرفوض"};
const day=new Intl.DateTimeFormat("ar-LB",{timeZone:"Asia/Beirut",dateStyle:"medium"});
let rows=[],generation=0;
function node(tag,text){
  const n=document.createElement(tag);n.textContent=text;return n;
}
function options(select,data,placeholder){
  select.replaceChildren();
  if(placeholder)select.add(new Option(placeholder,""));
  for(const [value,text] of data)select.add(new Option(text,value));
}
function render(){
  const items=rows.filter(item=>["area","education","status"].every(k=>!el(k).value||item[k]===el(k).value)
    &&(item.name+" "+item.phone).toLowerCase().includes(el("search").value.toLowerCase().trim()));
  const counts=new Map();
  for(const r of rows)counts.set(r.phone,(counts.get(r.phone)||0)+1);
  const today=day.format(Date.now());
  el("stats").textContent="كل الطلبات "+rows.length+" · المعروض "+items.length+" · اليوم "+items.filter(r=>day.format(r.createdAt)===today).length+" · المقبول "+items.filter(r=>r.status==="accepted").length;
  const list=el("rows");list.replaceChildren();
  for(const row of items){
    const card=node("article","");
    card.append(node("h3",row.name+" — "+row.area),node("p",row.education+" · مواليد "+row.birth+" · "+day.format(row.createdAt)+" · "+row.source));
    if(counts.get(row.phone)>1)card.append(node("strong","رقم مكرّر · "+counts.get(row.phone)+" طلبات"));
    if(row.note)card.append(node("p",row.note));
    const actions=node("div","");actions.className="actions";
    const tel=node("a",row.phone);tel.href="tel:"+row.phone;tel.dir="ltr";
    const wa=node("a","واتساب");wa.href="https://wa.me/"+row.phone.slice(1);wa.target="_blank";wa.rel="noopener noreferrer";
    const select=node("select","");options(select,Object.entries(labels));select.value=row.status;
    select.setAttribute("aria-label","حالة طلب "+row.name);
    select.onchange=async()=>{
      select.disabled=true;
      try{
        await call("manageJobs",{action:"status",id:row.id,status:select.value});
        row.status=select.value;render();
      }catch{select.value=row.status;el("message").textContent="تعذّر حفظ الحالة."}
      finally{select.disabled=false}
    };
    actions.append(tel,wa,select);card.append(actions);list.append(card);
  }
}
async function load(user){
  const current=++generation;
  rows=[];el("rows").replaceChildren();
  for(const key of ["area","education","status","stats"])el(key).replaceChildren();
  el("panel").hidden=true;
  el("message").textContent=user?"جارٍ تحميل الطلبات…":"سجّل الدخول من لوحة الإدارة.";
  if(!user)return;
  try{
    const all=[];
    while(true){
      const {items}=await call("manageJobs",{action:"list",after:all.at(-1)?.id||null});
      if(current!==generation)return;
      all.push(...items);
      if(items.length<200)break;
    }
    rows=all.sort((a,b)=>b.createdAt-a.createdAt);
    for(const key of ["area","education"]){
      const values=[...new Set(rows.map(r=>r[key]))].sort();
      options(el(key),values.map(v=>[v,v+" ("+rows.filter(r=>r[key]===v).length+")"]),key==="area"?"كل المناطق":"كل الشهادات");
    }
    options(el("status"),Object.entries(labels),"كل الحالات");
    el("message").textContent="";el("panel").hidden=false;render();
  }catch(e){el("message").textContent=e.code==="functions/permission-denied"?"للمديرين فقط.":"تعذّر تحميل الطلبات. أعد تحميل الصفحة."}
}
for(const key of ["search","area","education","status"])el(key).oninput=render;
const auth=getAuth(app);
el("refresh").onclick=()=>load(auth.currentUser);
onAuthStateChanged(auth,load);
