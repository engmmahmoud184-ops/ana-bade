import { app } from "./firebase.js";

const panel = document.querySelector("#business-panel");
const find = s => panel.querySelector(s);
const keys = ["impressions","profiles","whatsapp","calls","maps"];
const labels = ["ظهور بالبحث","زيارات البروفايل","واتساب","اتصال","فتح الموقع الجغرافي"];
const fmt = n => n.toLocaleString("en-US");
let rows = [], version = 0;
const node = (tag,text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
function render() {
  const term = find("input").value.trim().toLowerCase();
  const sort = find("#biz-sort").value;
  const data = rows.filter(r=>(r.name+" "+r.town).toLowerCase().includes(term))
    .sort((a,b)=>(b[sort]-a[sort]) || a.name.localeCompare(b.name,"ar"));
  find("#biz-count").textContent = fmt(data.length)+" من "+fmt(rows.length);
  const totals = find("#biz-totals"), list = find("#biz-list");
  totals.replaceChildren();
  list.replaceChildren();
  keys.forEach((key,i)=>{
    const card=node("div","");
    card.append(node("span",labels[i]),node("b",fmt(data.reduce((n,r)=>n+r[key],0))));
    totals.append(card);
  });
  for (const row of data) {
    const item = node("article","");
    const title = node("div","");
    title.append(node("strong",row.name),node("small",row.town));
    item.append(title);
    keys.forEach((key,i)=>{
      const cell=node("div","");
      cell.append(node("span",labels[i]),node("b",fmt(row[key])));
      item.append(cell);
    });
    list.append(item);
  }
  if (!data.length) list.append(node("p","ما في بزنس مطابق."));
}
export function clearBusinessReport() {
  version++;
  rows = [];
  for (const id of ["#biz-list","#biz-totals","#biz-count","#biz-status"]) find(id).replaceChildren();
  find("input").value = "";
}
export async function loadBusinessReport() {
  const current = ++version;
  rows = [];
  for (const id of ["#biz-list","#biz-totals","#biz-count"]) find(id).replaceChildren();
  find("#biz-status").textContent = "جارٍ تحميل الإحصائيات…";
  try {
    const {getFunctions,httpsCallable} = await import("https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js");
    const {data} = await httpsCallable(getFunctions(app),"businessReport")({days:Number(find("#biz-days").value)});
    if (current !== version) return;
    rows = data.rows;
    const start = data.since > data.first ? data.since : data.first;
    find("#biz-status").textContent = data.first ? "من "+start+" حتى "+data.today+" · توقيت بيروت" : "لم تُسجّل حركة بعد بدء القياس.";
    render();
  } catch {
    if (current === version) find("#biz-status").textContent = "تعذّر تحميل الإحصائيات. تحقّق من الصلاحيات وأعد المحاولة.";
  }
}
keys.forEach((key,i)=>find("#biz-sort").add(new Option(labels[i],key)));
find("#biz-days").onchange = loadBusinessReport;
find("button").onclick = loadBusinessReport;
find("input").oninput = find("#biz-sort").onchange = () => {if (rows.length) render();};
document.querySelector('[data-panel="business-panel"]').addEventListener("click",loadBusinessReport);
