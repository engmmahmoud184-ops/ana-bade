import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { auth } from "./auth.js";
import { db } from "./firebase.js";
import { getAllCategoriesAdmin, getAllProvidersAdmin, getAllRegionsAdmin, getAllSpecialtiesAdmin, getAllTownsAdmin, renewProviderListingAdmin, updateProviderAdmin } from "./services/admin-data-service.js?v=10.1.2";
import { isListingExpired, isProviderVisible, listingExpiryMs, renewedListingExpiry } from "./listing-term.js";

const $ = selector => document.querySelector(selector);
const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};

let providers = [];
let regions = [];
let towns = [];
let categories = [];
let specialties = [];
let regionById = new Map();
let townById = new Map();
let categoryById = new Map();

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLocaleLowerCase("ar")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function providerSearchText(item) {
  const region = regionById.get(item.regionId);
  const town = townById.get(item.townId);
  const category = categoryById.get(item.categoryId);
  return normalize([
    item.name, item.phone, item.whatsapp, item.address, item.description,
    region?.nameAr, region?.nameEn, town?.nameAr, town?.nameEn,
    category?.nameAr, category?.nameEn, item.referralCode
  ].filter(Boolean).join(" "));
}

function matchesSearch(item, term) {
  const tokens = normalize(term).split(" ").filter(Boolean);
  const haystack = providerSearchText(item);
  return tokens.every(token => haystack.includes(token));
}

function formatDate(value) {
  if (!value) return "—";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ar-LB", { dateStyle:"medium" }).format(date);
}

function metaRow(label, value) {
  const row = make("div");
  row.append(make("span", null, label), make("strong", null, value || "—"));
  return row;
}

function actionButton(label, className, handler) {
  const button = make("button", className, label);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

function updateSummary() {
  $("#total-count").textContent = providers.length.toLocaleString("en-US");
  $("#active-count").textContent = providers.filter(item => isProviderVisible(item)).length.toLocaleString("en-US");
  $("#inactive-count").textContent = providers.filter(item => !item.isActive).length.toLocaleString("en-US");
  $("#expired-count").textContent = providers.filter(item => isListingExpired(item)).length.toLocaleString("en-US");
  const received = providers.reduce((total, item) => total + (Number(item.amountReceivedUsd) || 0), 0);
  $("#received-total").textContent = received.toLocaleString("en-US", { minimumFractionDigits:2, maximumFractionDigits:2 });
}

function filteredProviders() {
  const term = $("#provider-search").value;
  const status = $("#status-filter").value;
  const regionId = $("#region-filter").value;
  const categoryId = $("#category-filter").value;
  return providers.filter(item => {
    if (!matchesSearch(item, term)) return false;
    if (status === "active" && !isProviderVisible(item)) return false;
    if (status === "inactive" && item.isActive) return false;
    if (status === "expired" && !isListingExpired(item)) return false;
    if (status === "no-expiry" && listingExpiryMs(item) !== null) return false;
    if (status === "verified" && !item.isVerified) return false;
    if (regionId !== "all" && item.regionId !== regionId) return false;
    if (categoryId !== "all" && item.categoryId !== categoryId) return false;
    return true;
  });
}

function renderProviders() {
  const items = filteredProviders();
  const grid = $("#providers-grid");
  grid.replaceChildren();
  $("#results-count").textContent = `عرض ${items.length.toLocaleString("en-US")} من أصل ${providers.length.toLocaleString("en-US")} مسجّل`;
  if (!items.length) {
    grid.append(make("div", "notice providers-empty", "لا توجد نتائج مطابقة للبحث والفلاتر."));
    return;
  }
  items.forEach(item => {
    const card = make("article", "registered-card");
    const head = make("div", "registered-card-head");
    const avatar = make("div", "registered-avatar", (item.name || "خ").trim().charAt(0));
    if (item.imageUrl) { avatar.style.backgroundImage = `url(${JSON.stringify(item.imageUrl)})`; avatar.textContent = ""; }
    const title = make("div", "registered-title");
    const badges = make("div", "item-badges");
    if (isListingExpired(item)) badges.append(make("span", "inactive-pill", "منتهي الاشتراك"));
    if (!item.isActive) badges.append(make("span", "inactive-pill", "معطّل إداريًا"));
    if (isProviderVisible(item)) badges.append(make("span", "active-pill", "فعّال"));
    if (listingExpiryMs(item) === null) badges.append(make("span", "inactive-pill", "بلا تاريخ انتهاء"));
    if (item.isVerified) badges.append(make("span", "verified-badge", "موثّق"));
    title.append(make("h2", null, item.name || "مقدم خدمة"), make("p", null, `${townById.get(item.townId)?.nameAr || "بلدة غير محددة"} · ${categoryById.get(item.categoryId)?.nameAr || "فئة غير محددة"}`), badges);
    head.append(avatar, title);
    const meta = make("div", "registered-meta");
    meta.append(
      metaRow("الهاتف", item.phone),
      metaRow("المنطقة", regionById.get(item.regionId)?.nameAr),
      metaRow("العنوان", item.address),
      metaRow("المبلغ المقبوض", `${(Number(item.amountReceivedUsd) || 0).toFixed(2)} USD`),
      metaRow("انتهاء الاشتراك", formatDate(item.listingExpiresAt)),
      metaRow("آخر تجديد", formatDate(item.listingRenewedAt))
    );
    const actions = make("div", "registered-actions");
    const profileLink = make("a", null, "عرض البروفايل");
    profileLink.href = `provider.html?id=${encodeURIComponent(item.id)}&preview=admin`;
    profileLink.target = "_blank";
    profileLink.rel = "noopener";
    actions.append(
      profileLink,
      actionButton("تعديل", "plain-button", () => editProvider(item)),
      actionButton("تجديد لسنتين", "secondary-button", event => renewProvider(item, event.currentTarget)),
      actionButton(item.isVerified ? "إلغاء التوثيق" : "توثيق", "plain-button", () => toggleProvider(item, "isVerified")),
      actionButton(item.isActive ? "تعطيل" : "تفعيل", `${item.isActive ? "danger-button" : "secondary-button"} wide-action`, () => toggleProvider(item, "isActive"))
    );
    card.append(head, meta, actions);
    grid.append(card);
  });
}

async function renewProvider(item, button) {
  const expiry = renewedListingExpiry(item);
  if (!confirm(`هل أكّدت الدفع وتريد تجديد اشتراك «${item.name}» حتى ${formatDate(expiry)}؟`)) return;
  button.disabled = true;
  try {
    item.listingExpiresAt = await renewProviderListingAdmin(item.id, listingExpiryMs(item));
    item.listingRenewedAt = new Date();
    updateSummary();
    renderProviders();
  } catch (error) {
    console.error(error);
    alert(error.message || "تعذّر تجديد الاشتراك.");
    button.disabled = false;
  }
}

async function toggleProvider(item, key) {
  const next = !item[key];
  const label = key === "isActive" ? (next ? "تفعيل" : "تعطيل") : (next ? "توثيق" : "إلغاء توثيق");
  if (!confirm(`هل تريد ${label} ${item.name}؟`)) return;
  try {
    await updateProviderAdmin(item.id, { [key]:next });
    item[key] = next;
    updateSummary();
    renderProviders();
  } catch (error) {
    console.error(error);
    alert("تعذر حفظ التغيير.");
  }
}

function editProvider(item) {
  const dialog = document.createElement("dialog");
  dialog.className = "provider-editor";
  dialog.setAttribute("aria-labelledby", "provider-editor-title");
  const form = make("form", "form-card");
  const title = make("h2", null, `تعديل بروفايل ${item.name || ""}`);
  title.id = "provider-editor-title";
  const grid = make("div", "form-grid");
  const fields = {};
  function field(key, label, type = "text") {
    const wrapper = make("label", type === "textarea" ? "field field-full" : "field");
    const control = document.createElement(["select", "textarea"].includes(type) ? type : "input");
    if (control.tagName === "INPUT") control.type = type;
    if (type === "checkbox") control.checked = item[key] === true;
    else control.value = item[key] ?? "";
    wrapper.append(make("span", null, label), control);
    grid.append(wrapper);
    fields[key] = control;
    return control;
  }

  field("name", "اسم البزنس").required = true;
  const region = field("regionId", "المنطقة", "select");
  const town = field("townId", "البلدة", "select");
  const category = field("categoryId", "الفئة", "select");
  const specialty = field("specialtyIds", "الاختصاصات", "select");
  specialty.multiple = true;
  specialty.size = 5;
  function options(select, items, selected) {
    const values = new Set(Array.isArray(selected) ? selected : [selected]);
    select.replaceChildren();
    if (!select.multiple) select.add(new Option("اختر", ""));
    for (const entry of items) {
      select.add(new Option(entry.nameAr || entry.nameEn || entry.id, entry.id, false, values.has(entry.id)));
      values.delete(entry.id);
    }
    for (const id of values) {
      if (id) select.add(new Option(id, id, false, true));
    }
  }
  options(region, regions, item.regionId);
  options(town, towns.filter(entry => entry.regionId === region.value), item.townId);
  options(category, categories, item.categoryId);
  options(specialty, specialties.filter(entry => entry.categoryId === category.value), item.specialtyIds);
  region.addEventListener("change", () => options(town, towns.filter(entry => entry.regionId === region.value)));
  category.addEventListener("change", () => options(specialty, specialties.filter(entry => entry.categoryId === category.value)));

  field("phone", "الهاتف", "tel");
  field("whatsapp", "واتساب", "tel");
  field("address", "العنوان");
  field("description", "النبذة", "textarea");
  field("providedItems", "المنتجات والخدمات، بند بكل سطر (حتى 10)", "textarea").value =
    Array.isArray(item.providedItems) ? item.providedItems.join("\n") : "";
  for (const [key, label] of Object.entries({
    googleMapsUrl:"رابط الخريطة", websiteUrl:"الموقع الإلكتروني", facebookUrl:"فيسبوك",
    instagramUrl:"إنستغرام", youtubeUrl:"يوتيوب", tiktokUrl:"تيك توك", imageUrl:"رابط اللوغو أو الصورة"
  })) field(key, label, "url");
  field("email", "البريد الإلكتروني", "email");
  field("referralCode", "رمز المندوب");
  const amount = field("amountReceivedUsd", "المبلغ المقبوض بالدولار", "number");
  amount.min = "0";
  amount.step = "0.01";
  field("isActive", "منشور", "checkbox");
  field("isVerified", "بيانات التواصل مراجَعة", "checkbox");

  const status = make("p", "form-status");
  status.setAttribute("role", "status");
  const controls = make("div", "submit-row");
  const save = make("button", "primary-button", "حفظ التعديلات");
  const cancel = actionButton("إلغاء", "plain-button", () => dialog.close());
  controls.append(save, cancel, status);
  form.append(title, grid, controls);
  dialog.append(form);
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once:true });
  dialog.addEventListener("cancel", event => { if (save.disabled) event.preventDefault(); });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled) return;
    const changes = Object.fromEntries(Object.entries(fields).map(([key, control]) =>
      [key, control.type === "checkbox" ? control.checked : control.value.trim()]));
    changes.specialtyIds = [...specialty.selectedOptions].map(option => option.value);
    changes.providedItems = changes.providedItems.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    changes.amountReceivedUsd = Number(amount.value);
    changes.referralCode = changes.referralCode.toUpperCase();
    if (!changes.name || changes.providedItems.length > 10 || changes.providedItems.some(value => value.length > 40)) {
      status.textContent = "أدخل اسماً صالحاً وحتى 10 بنود، بحد أقصى 40 حرفاً للبند.";
      return;
    }
    if (fields.imageUrl.value.trim() !== (item.imageUrl || "")) changes.imagePath = "";
    save.disabled = cancel.disabled = true;
    status.textContent = "جارٍ الحفظ…";
    try {
      await updateProviderAdmin(item.id, changes);
      Object.assign(item, changes);
      providers.sort((a, b) => (a.name || "").localeCompare(b.name || "", "ar"));
      dialog.close();
      updateSummary();
      renderProviders();
    } catch (error) {
      console.error(error);
      status.textContent = "تعذر حفظ التعديلات. حاول مجدداً.";
      save.disabled = cancel.disabled = false;
    }
  });
  dialog.showModal();
}

function fillSelect(select, items, label) {
  select.replaceChildren(new Option(label, "all"));
  items.forEach(item => select.add(new Option(item.nameAr || item.nameEn || item.id, item.id)));
}

async function loadProviders() {
  $("#providers-grid").replaceChildren(make("div", "notice providers-empty", "جارٍ تحميل المسجّلين…"));
  try {
    [providers, regions, towns, categories, specialties] = await Promise.all([
      getAllProvidersAdmin(), getAllRegionsAdmin(), getAllTownsAdmin(), getAllCategoriesAdmin(), getAllSpecialtiesAdmin()
    ]);
    regionById = new Map(regions.map(item => [item.id, item]));
    townById = new Map(towns.map(item => [item.id, item]));
    categoryById = new Map(categories.map(item => [item.id, item]));
    fillSelect($("#region-filter"), regions, "كل المناطق");
    fillSelect($("#category-filter"), categories, "كل الفئات");
    updateSummary();
    renderProviders();
  } catch (error) {
    console.error(error);
    $("#providers-grid").replaceChildren(make("div", "notice notice-error providers-empty", "تعذر تحميل المسجّلين."));
  }
}

[$("#provider-search"), $("#status-filter"), $("#region-filter"), $("#category-filter")].forEach(element => element.addEventListener("input", renderProviders));
$("#clear-filters").addEventListener("click", () => {
  $("#provider-search").value = "";
  $("#status-filter").value = "all";
  $("#region-filter").value = "all";
  $("#category-filter").value = "all";
  renderProviders();
});
$("#refresh-providers").addEventListener("click", loadProviders);
$("#logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async user => {
  const access = $("#access-card");
  const dashboard = $("#providers-dashboard");
  if (!user) {
    access.replaceChildren(make("p", null, "يجب تسجيل الدخول من لوحة الإدارة أولاً."));
    const link = make("a", "primary-button", "الذهاب إلى تسجيل الدخول");
    link.href = "admin.html";
    access.append(link);
    dashboard.classList.add("hidden");
    return;
  }
  try {
    const admin = await getDoc(doc(db, "admins", user.uid));
    if (!admin.exists() || admin.data().isActive !== true) throw new Error("Not admin");
    access.classList.add("hidden");
    dashboard.classList.remove("hidden");
    $("#admin-email").textContent = user.email || "حساب إدارة";
    await loadProviders();
  } catch (error) {
    console.error(error);
    access.replaceChildren(make("p", null, "هذا الحساب لا يملك صلاحية الإدارة."));
    dashboard.classList.add("hidden");
    await signOut(auth);
  }
});
