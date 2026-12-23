import { isProviderVisible, listingExpiryMs } from "./listing-term.js";

export function summarizeHealth(providers, requests, now = Date.now()) {
  const byId = new Map(), byProvider = new Map();
  for (const r of requests) {
    if (r.status !== "approved") continue;
    if (r.id) byId.set(r.id, r);
    if (r.providerId) byProvider.set(r.providerId, byProvider.has(r.providerId) ? false : r);
  }
  const summary = { total: 0, paid: 0, waived: 0, cents: 0, expiring: 0, undated: 0,
    review: [], towns: new Map(), categories: new Map(), regions: new Map(), specialties: new Set() };
  for (const p of providers) {
    if (!isProviderVisible(p, now)) continue;
    summary.total++;
    const r = byId.get(p.publishedFromRequestId) || byProvider.get(p.id);
    const linked = r && (!r.providerId || r.providerId === p.id) &&
      (!p.publishedFromRequestId || r.id === p.publishedFromRequestId) &&
      (!byProvider.has(p.id) || byProvider.get(p.id) === r);
    const amount = Number(r?.amountReceivedUsd);
    let kind = "review";
    if (linked && r.paymentStatus === "paid" && Number.isFinite(amount) && amount > 0) {
      kind = "paid";
      summary.cents += Math.round(amount * 100);
    } else if (linked && r.paymentStatus === "waived" && Number(r.amountReceivedUsd ?? 0) === 0) {
      kind = "waived";
    }
    if (kind === "review") summary.review.push(p.name || p.id);
    else summary[kind]++;
    const expiry = listingExpiryMs(p);
    if (expiry === null) summary.undated++;
    else if (expiry <= now + 30 * 86400000) summary.expiring++;
    for (const id of p.specialtyIds || []) if (id) summary.specialties.add(id);
    for (const [map, id] of [[summary.towns,p.townId],[summary.categories,p.categoryId],[summary.regions,p.regionId]]) {
      if (!id) continue;
      if (!map.has(id)) map.set(id,{total:0,paid:0,waived:0,review:0});
      const group = map.get(id);
      group.total++;
      group[kind]++;
    }
  }
  return summary;
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
const pct = (n,total) => total ? (100*n/total).toFixed(2)+"%" : "—";
function breakdown(title, groups, labels) {
  const box = el("section", null, "health-breakdown");
  const table = el("table");
  const head = table.createTHead().insertRow();
  for (const label of [title,"فعّال","مدفوع","معفى","مراجعة","نسبة الدفع"]) head.append(el("th",label));
  const body = table.createTBody();
  for (const [id,g] of [...groups].sort((a,b)=>b[1].total-a[1].total || b[1].paid-a[1].paid)) {
    const row = body.insertRow();
    row.append(el("th",labels.get(id)||id));
    for (const value of [g.total,g.paid,g.waived,g.review,pct(g.paid,g.total)]) row.append(el("td",value));
  }
  box.append(el("h3","التوزيع حسب "+title),table);
  return box;
}

export function renderHealth(root, providers, requests, towns, categories, regions) {
  const s = summarizeHealth(providers,requests);
  const grid = el("div",null,"health-grid");
  function card(label,value,detail,cls) {
    const item = el("article",null,cls);
    item.append(el("span",label),el("strong",value),el("small",detail));
    grid.append(item);
  }
  card("البزنسات الفعّالة",s.total,"كل بروفايل يُحسب مرة واحدة","health-total");
  card("مدفوعة",s.paid,pct(s.paid,s.total),"health-paid");
  card("معفاة",s.waived,pct(s.waived,s.total),"health-free");
  card("بحاجة لمراجعة",s.review.length,pct(s.review.length,s.total));
  const names = items => new Map(items.map(x=>[x.id,x.nameAr||x.nameEn||x.id]));
  const regionNames = names(regions);
  const townNames = new Map(towns.map(t=>[t.id,[t.nameAr||t.nameEn||t.id,regionNames.get(t.regionId)].filter(Boolean).join(" · ")]));
  card("بلدات مغطّاة",s.towns.size,"ضمن "+s.regions.size+" مناطق");
  card("فئات مغطّاة",s.categories.size,s.specialties.size+" اختصاصات مختلفة");
  card("المقبوض عند التسجيل","$"+(s.cents/100).toFixed(2),"قبل العمولات · متوسط المدفوع "+(s.paid?"$"+(s.cents/100/s.paid).toFixed(2):"—"));
  card("تنتهي خلال 30 يوماً",s.expiring,"بلا تاريخ انتهاء محدّد "+s.undated);
  root.replaceChildren(grid);
  if (!s.total) {root.append(el("p","لا توجد اشتراكات فعّالة حالياً."));return 0;}
  if (s.review.length) root.append(el("p","سجلّ قبض ناقص أو متعارض — "+s.review.join("، "),"health-warning"));
  root.append(el("p","يشمل الحساب الإعفاءات الفعّالة حتى لو كانت تجريبية. نسبة الدفع في كل صف محسوبة من الفعّالين فيه."));
  for (const [title,groups,labels] of [["البلدة",s.towns,townNames],["الفئة",s.categories,names(categories)],["المنطقة",s.regions,regionNames]]) {
    if (groups.size) root.append(breakdown(title,groups,labels));
  }
  return s.total;
}
