import { collection, query, where, limit, doc, getDocsFromServer, getDocFromServer } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { db } from "./firebase.js";
import { auth } from "./auth.js";
import { splitCommission } from "./commission-editor.js?v=2";

async function lookup(code, kind) {
  if (!code) return {note:"ما في كود مندوب على هالطلب."};
  const accounts = collection(db,"referralAccounts");
  const matches = await getDocsFromServer(query(accounts,where("referralCode","==",code),limit(2)));
  const seller = matches.docs[0];
  if (matches.size !== 1 || seller.data().isActive !== true)
    return {note:"تعذّر تحديد مندوب فعّال واحد لهذا الكود. راجع التوزيع يدوياً."};
  const {leaderUid,name} = seller.data();
  const profile = await getDocFromServer(doc(db,"referralAdminProfiles",seller.id));
  const saved = profile.data()?.commissions?.[kind];
  let leader;
  if (leaderUid) {
    leader = (await getDocFromServer(doc(accounts,leaderUid))).data();
    if (leader?.isActive !== true || leader.leaderUid || leaderUid === seller.id)
      return {note:"راجع ارتباط المندوب بقائد فريق فعّال قبل توزيع العمولات."};
  }
  const entries = [{label:(leader ? "المندوب" : "القائد · بيع مباشر")+" — "+(name || code),key:"seller",percent:leader ? 30 : 40}];
  if (leader) entries.push({label:"قائد الفريق — "+(leader.name || leader.referralCode),key:"leader",percent:20});
  for (const entry of entries) {
    entry.rule = saved?.[entry.key] ?? {unit:"percent",value:entry.percent*100};
    entry.source = saved?.[entry.key] ? "محفوظة" : "مقترحة";
  }
  return {entries};
}

export async function reviewCollection(item, kind, expiry = "") {
  if (document.querySelector("#collection-review") || !auth.currentUser) return null;
  const uid = auth.currentUser.uid;
  const renewal = kind === "renewal";
  const dialog = document.createElement("dialog");
  dialog.id = "collection-review";
  dialog.dir = "rtl";
  dialog.style.cssText = "width:min(92vw,460px);max-height:90dvh;margin:auto;border:0;border-radius:20px;padding:22px;color:#123c31;box-shadow:0 20px 80px #0004";
  dialog.innerHTML = `<form style="display:grid;gap:12px">
    <strong style="font-size:1.2rem"></strong>
    <label>المبلغ المقبوض بالدولار<input type="number" required min="0" max="1000000" step="0.01"></label>
    <section>جارٍ التحقق من العمولات…</section>
    <output aria-live="polite" style="font-weight:700"></output>
    <small></small>
    <button class="primary-button" disabled type="submit"></button>
    <button class="plain-button" type="button">إلغاء</button>
  </form>`;
  const form = dialog.querySelector("form");
  const total = form.querySelector("input");
  const section = form.querySelector("section");
  const output = form.querySelector("output");
  const submit = form.querySelector("[type=submit]");
  form.querySelector("strong").textContent = (renewal ? "تجديد" : "تسجيل") + " · " + item.name;
  form.querySelector("small").textContent = (renewal ? "التأكيد يمدّد الاشتراك حتى "+expiry+" فقط. مبلغ التجديد للمعاينة ولن يُسجّل." : "التأكيد يسجّل المبلغ المقبوض وينشر البروفايل.")+" توزيع العمولات للمعاينة فقط. الدفعات تُسجّل يدوياً.";
  submit.textContent = renewal ? "أكّدت الدفع · تجديد الاشتراك" : "تأكيد التحصيل والنشر";
  if (!renewal) total.value = item.feeUsd ?? 15;
  document.body.append(dialog);
  let result = null;
  const closed = new Promise(resolve => {
    dialog.onclose = () => {dialog.remove(); resolve(result);};
  });
  form.querySelector("[type=button]").onclick = () => dialog.close();
  form.onsubmit = event => event.preventDefault();
  dialog.showModal();
  const {entries = [],note} = await lookup(item.referralCode,kind).catch(() => ({note:"تعذّر تحميل النسب. لا يوجد اقتراح متاح حالياً."}));
  if (!dialog.open) return closed;
  if (auth.currentUser?.uid !== uid) {dialog.close();return closed;}
  section.textContent = note || "توزيع مقترح بالدولار · عدّل الحصص أو ضع صفراً";
  for (const entry of entries) {
    const label = document.createElement("label");
    label.style.cssText = "display:block;margin-top:10px";
    const rate = entry.rule.value / 100 + (entry.rule.unit === "percent" ? "%" : " USD");
    label.textContent = entry.label+" ("+rate+" · "+entry.source+")";
    entry.input = total.cloneNode();
    entry.input.value = "";
    label.append(entry.input);
    section.append(label);
  }
  for (const input of form.querySelectorAll("input")) input.style.cssText = "display:block;width:100%;padding:9px;border:1px solid #91b5a5;border-radius:9px;font:inherit;direction:ltr";
  function refresh(suggest) {
    submit.disabled = true;
    output.textContent = "";
    if (!total.validity.valid) return;
    const cents = Math.round(total.valueAsNumber*100);
    if (suggest) {
      for (const entry of entries) {
        try {
          const share = cents ? splitCommission(cents,{seller:entry.rule}).seller : 0;
          entry.input.value = (share/100).toFixed(2);
        } catch {entry.input.value = "";}
      }
    }
    if (entries.some(e=>!e.input.validity.valid)) {
      output.textContent = "أدخل حصة صحيحة ضمن المبلغ المقبوض.";
      return;
    }
    const rest = cents - entries.reduce((sum,e)=>sum+Math.round(e.input.valueAsNumber*100),0);
    if (rest < 0) {output.textContent = "مجموع الحصص يتجاوز المبلغ المقبوض. عدّل التوزيع.";return;}
    if (entries.length) output.textContent = "حصة أنا بدي المقترحة · "+(rest/100).toFixed(2)+" USD";
    submit.disabled = false;
  }
  form.oninput = event => refresh(event.target === total);
  form.onsubmit = event => {
    event.preventDefault();
    refresh(false);
    if (submit.disabled || auth.currentUser?.uid !== uid) return;
    result = total.valueAsNumber;
    dialog.close();
  };
  refresh(true);
  return closed;
}
