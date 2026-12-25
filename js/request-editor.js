import { businessVideo } from "./business-video.js?v=1";
import { collection, doc, getDocs, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { db } from "./firebase.js";
import { getAllCategoriesAdmin, getAllSpecialtiesAdmin, getAllRegionsAdmin, getAllTownsAdmin } from "./services/admin-data-service.js?v=10.1.1";

const normalize = value => (value || "").trim().toUpperCase();
const fields = [
  ["name","اسم مقدّم الخدمة",100,2], ["phone","الهاتف",30,5],
  ["whatsapp","واتساب",30], ["address","العنوان",200,3],
  ["description","نبذة عن الخدمة",600], ["providedItems","المنتجات والخدمات، بند بكل سطر (حتى 10)",500],
  ["email","البريد الإلكتروني",150], ["websiteUrl","الموقع الإلكتروني",500],
  ["googleMapsUrl","رابط الخريطة",500], ["facebookUrl","فيسبوك",500],
  ["instagramUrl","إنستغرام",500], ["videoUrl","رابط الفيديو التعريفي",500], ["youtubeUrl","يوتيوب",500], ["tiktokUrl","تيك توك",500]
];

function resolveDiscount(item, accounts, input) {
  const code = normalize(input);
  const matches = accounts.filter(a => normalize(a.referralCode) === code && a.isActive === true);
  const account = code && matches.length === 1 ? matches[0] : null;
  if (code && !account) {
    if (code === normalize(item.referralCode)) {
      return { message:"الكود الحالي غير متاح أو مكرّر. سيبقى الكود والرسم كما هما ما لم تغيّرهما.", patch:{} };
    }
    return { error:matches.length ? "الكود مكرّر بين المندوبين. راجع الحسابات." : "ما لقينا مندوب فعّال بهالكود." };
  }
  const changed = code !== (item.referralCode || "") || (account && item.feeUsd !== 10);
  const fee = changed ? (account ? 10 : 15) : (item.feeUsd ?? 15);
  return {
    account,
    message:account ? account.name + " · خصم 5 دولارات · المطلوب 10 دولارات" : "بدون مندوب · المطلوب " + fee + " دولار",
    patch:changed ? { referralCode:code, feeUsd:fee } : {}
  };
}

async function savePending(item, patch, account) {
  const ref = doc(db,"providerRequests",item.id);
  await runTransaction(db, async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.status !== "pending") throw Error("الطلب لم يعد قيد المراجعة. حدّث الصفحة.");
    for (const key of new Set(["editedAt","referralCode","feeUsd",...Object.keys(patch)])) {
      if (JSON.stringify(current[key]) !== JSON.stringify(item[key])) {
        throw Error("تغيّر الطلب أثناء التعديل. حدّث الصفحة وراجعه من جديد.");
      }
    }
    if (account && "referralCode" in patch) {
      const rep = (await tx.get(account.ref)).data();
      if (rep?.isActive !== true || rep.referralCode !== patch.referralCode) {
        throw Error("تغيّر حساب المندوب. أعد فتح الطلب.");
      }
    }
    tx.update(ref,{...patch,editedAt:serverTimestamp()});
  });
}

function readChanges(form, item) {
  const patch = {};
  for (const [key,label,max,min=0] of fields) {
    const input = form.elements.namedItem(key);
    let value = input.value.trim();
    if (value === input.defaultValue.trim()) continue;
    if (key === "videoUrl" && value) {
      const video = businessVideo(value);
      if (!video) throw Error("ضع الرابط الكامل لفيديو عام أو اترك الحقل فارغاً.");
      value = video.original;
    }
    if (value && key.endsWith("Url")) {
      if (!/^[a-z][\w+.-]*:/i.test(value)) value = "https://" + value;
      if (!/^https?:\/\/[^\s]+$/i.test(value) || !URL.canParse(value)) throw Error("تحقّق من رابط " + label);
    }
    if (value.length < min || value.length > max) throw Error("تحقّق من طول حقل " + label);
    if (key === "providedItems") {
      value = value.split("\n").map(s => s.trim()).filter(Boolean);
      if (value.length > 10 || value.some(s => s.length < 2 || s.length > 40)) {
        throw Error("أدخل حتى 10 بنود، من حرفين إلى 40 حرفاً لكل بند.");
      }
    }
    patch[key] = value;
  }
  const { regionId, townId, categoryId, specialtyId } = form.elements;
  for (const select of [regionId,townId,categoryId]) {
    if (select.value !== item[select.name]) patch[select.name] = select.value;
  }
  if (specialtyId.value !== item.specialtyIds[0]) patch.specialtyIds = [specialtyId.value];
  if (patch.name || patch.regionId || patch.townId || patch.specialtyIds) {
    patch.paymentDescription = ["ANA BADDE", ...[regionId,townId,specialtyId].map(s => s.selectedOptions[0].text), patch.name || item.name].join(" | ").slice(0,300);
  }
  return patch;
}

function bindPair(parent, child, parents, children, parentId, childId) {
  function fill(select, rows, id) {
    select.replaceChildren(new Option("اختر…",""));
    for (const row of rows) {
      if (row.isActive === true || row.id === id) select.add(new Option(row.nameAr || row.id,row.id));
    }
    if (id && !Array.from(select.options).some(o => o.value === id)) select.add(new Option(id,id));
    select.value = id || "";
  }
  fill(parent,parents,parentId);
  function refresh() {
    fill(child, children.filter(row => row[parent.name] === parent.value), parent.value === parentId ? childId : "");
  }
  parent.onchange = refresh;
  refresh();
}

export async function openRequestEditor(item, reload, {regions,towns}) {
  const dialog = document.createElement("dialog");
  dialog.className = "request-editor";
  dialog.dir = "rtl";
  dialog.setAttribute("aria-labelledby","edit-title");
  dialog.innerHTML = `
    <form>
      <h2 id="edit-title">تعديل الطلب <bdi></bdi></h2>
      <fieldset disabled>
        <section>
          <label>المندوب<select name="rep"><option value="">بدون مندوب</option></select></label>
          <label>كود الخصم<input name="code" dir="ltr" maxlength="40" autocomplete="off"></label>
          <strong aria-live="polite"></strong>
          <small>بعد الحفظ بيظهر الطلب عند المندوب المحدّد. الموافقة وتسجيل المقبوضات خطوة منفصلة.</small>
        </section>
        <div class="edit-fields">
          <label>المنطقة<select required name="regionId"></select></label>
          <label>البلدة<select required name="townId"></select></label>
          <label>الفئة<select required name="categoryId"></select></label>
          <label>الاختصاص<select required name="specialtyId"></select></label>
        </div>
      </fieldset>
      <footer><span role="alert">جارٍ تحميل المعلومات…</span>
        <button type="submit" disabled class="plain-button">حفظ التعديلات</button>
        <button type="button" class="secondary-button">إلغاء</button>
      </footer>
    </form>`;
  const form = dialog.querySelector("form");
  const {rep,code,regionId,townId,categoryId,specialtyId} = form.elements;
  const status = dialog.querySelector('[role="alert"]');
  const submit = dialog.querySelector('[type="submit"]');
  const cancel = dialog.querySelector('[type="button"]');
  const group = dialog.querySelector("fieldset");
  dialog.querySelector("bdi").textContent = item.paymentReference;
  cancel.onclick = () => dialog.close();
  dialog.oncancel = e => { if (cancel.disabled) e.preventDefault(); };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  try {
    const [snapshot,categories,specialties,regionList,townList] = await Promise.all([
      getDocs(collection(db,"referralAccounts")), getAllCategoriesAdmin(), getAllSpecialtiesAdmin(),
      regions.length ? regions : getAllRegionsAdmin(), towns.length ? towns : getAllTownsAdmin()
    ]);
    if (!dialog.open) return;
    const accounts = snapshot.docs.map(d => ({...d.data(),ref:d.ref})).filter(a => a.isActive === true && a.referralCode);
    accounts.sort((a,b) => a.name.localeCompare(b.name,"ar"));
    for (const a of accounts) rep.add(new Option(a.name + " — " + a.referralCode,a.referralCode));
    const preview = () => {
      const result = resolveDiscount(item,accounts,code.value);
      rep.value = result.account?.referralCode ?? (normalize(code.value) ? "__unknown" : "");
      dialog.querySelector("strong").textContent = result.error || result.message;
      submit.disabled = !!result.error;
      status.textContent = "";
      return result;
    };
    code.value = item.referralCode || "";
    code.oninput = preview;
    rep.onchange = () => { code.value = rep.value; preview(); };
    bindPair(regionId,townId,regionList,townList,item.regionId,item.townId);
    bindPair(categoryId,specialtyId,categories,specialties,item.categoryId,item.specialtyIds[0]);
    const grid = dialog.querySelector(".edit-fields");
    for (const [key,title,max,min=0] of fields) {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement(["description","providedItems"].includes(key) ? "textarea" : "input");
      input.name = key;
      input.maxLength = max;
      input.required = min > 0;
      input.dir = "auto";
      if (key === "email") input.type = "email";
      input.defaultValue = key === "providedItems" ? (item.providedItems || []).join("\n") : item[key] || "";
      label.append(input);
      if (key === "name") grid.prepend(label);
      else grid.append(label);
    }
    group.disabled = false;
    preview();
    code.focus({preventScroll:true});
    form.onsubmit = async e => {
      e.preventDefault();
      if (group.disabled) return;
      try {
        const discount = preview();
        if (discount.error) return;
        const patch = {...readChanges(form,item),...discount.patch};
        if (!Object.keys(patch).length) { status.textContent = "ما في تعديلات للحفظ."; return; }
        group.disabled = submit.disabled = cancel.disabled = true;
        status.textContent = "جارٍ الحفظ…";
        await savePending(item,patch,discount.account);
        dialog.close();
        await reload();
      } catch (error) {
        group.disabled = submit.disabled = cancel.disabled = false;
        status.textContent = error.code ? "تعذّر الحفظ. تحقّق من الاتصال والصلاحيات." : error.message;
      }
    };
  } catch (error) {
    console.error(error);
    status.textContent = "تعذّر تحميل بيانات الطلب. أعد فتحه للمحاولة من جديد.";
  }
}
