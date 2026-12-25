import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { phoneHref, whatsappHref } from "./contact-links.js";
import { auth } from "./auth.js";
import { db, app } from "./firebase.js";
import { isProviderVisible } from "./listing-term.js";
import { statusTools } from "./status-tools.js";
import { isReferralPayoutPaid } from "./services/referral-payouts-service.js?v=10.1.3";

const $ = selector => document.querySelector(selector);
const make = (tag, className, text) => { const element = document.createElement(tag); if (className) element.className = className; if (text !== undefined) element.textContent = text; return element; };
const money = value => (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits:2, maximumFractionDigits:2 });
let account = null;
let registrations = [];
let payouts = [];
const published = new Map();

async function addStatusTools(row, item) {
  const id = item.providerId;
  if (item.status !== "approved" || typeof id !== "string" || !id || id.includes("/")) return;
  // Reuse the same public profile check while filtering this referral's list.
  if (!published.has(id)) {
    published.set(id, getDoc(doc(db, "providers", id)).then(snapshot => snapshot.data()).catch(() => {
      published.delete(id);
      return null;
    }));
  }
  const provider = await published.get(id);
  if (!row.isConnected || !isProviderVisible(provider)) return;
  if (provider.publishedFromRequestId && provider.publishedFromRequestId !== item.id) return;
  row.append(statusTools(id, provider.name || item.name));
}

function dateLabel(value) {
  if (!value) return "—";
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("ar-LB", { dateStyle:"medium" }).format(date);
}

function info(label, value, className = "") {
  const box = make("div");
  box.append(make("span", null, label), make("strong", className, value || "—"));
  return box;
}

function statusLabel(status) {
  return ({ approved:"مقبول", pending:"بانتظار المراجعة", rejected:"مرفوض" })[status] || status || "—";
}

function renderRegistrations() {
  const term = $("#referral-search").value.trim().toLocaleLowerCase("ar");
  const items = registrations.filter(item => `${item.name || ""} ${statusLabel(item.status)} ${item.status === "pending" ? [item.phone,item.whatsapp,item.paymentReference].join(" ") : ""}`.toLocaleLowerCase("ar").includes(term));
  const list = $("#referral-registrations");
  list.replaceChildren();
  $("#referral-results-count").textContent = `${items.length.toLocaleString("en-US")} تسجيل`;
  if (!items.length) return list.append(make("div", "finance-empty", term ? "لا توجد نتائج مطابقة." : "لم يسجّل أحد على رمزك بعد."));
  const byRequest = new Map(payouts.filter(item => item.requestId).map(item => [item.requestId, item]));
  items.forEach(item => {
    const payout = byRequest.get(item.id);
    const paid = payout && isReferralPayoutPaid(payout);
    const row = make("article", "finance-row");
    row.append(info("الاسم أو البزنس", item.name), info("الحالة", statusLabel(item.status)), info("تاريخ التسجيل", dateLabel(item.createdAt)), info("تاريخ القرار", dateLabel(item.reviewedAt)), info("حالة المحاسبة", paid ? "تمّت المحاسبة" : "لم تتمّ المحاسبة"), info("المبلغ المدفوع", paid ? money(payout.amountUsd) + " USD" : "—"));
    if (item.status === "pending" && account?.referralCode && account.referralCode === item.referralCode) {
      const button = make("button", "plain-button referral-open", "عرض تفاصيل الطلب");
      button.type = "button";
      button.onclick = () => openPendingDetails(item.id);
      row.append(button);
    }
    list.append(row);
    addStatusTools(row, item);
  });
}

function renderPayouts() {
  const list = $("#referral-payouts");
  list.replaceChildren();
  const paid = payouts.filter(isReferralPayoutPaid);
  $("#referral-payouts-count").textContent = `${paid.length.toLocaleString("en-US")} دفعة`;
  if (!paid.length) return list.append(make("div", "finance-empty", "لا توجد دفعات مسجلة لك بعد."));
  paid.forEach(item => {
    const row = make("article", "finance-row");
    row.append(info("الاسم أو البزنس", item.registrationName || "دفعة سابقة غير مرتبطة بتسجيل"), info("المبلغ", `${money(item.amountUsd)} USD`, "finance-positive"), info("التاريخ", dateLabel(item.paidAt || item.createdAt)), info("الملاحظة", item.note));
    list.append(row);
  });
}

async function loadReferralData() {
  loadTeam();
  published.clear();
  activeDetails?.close();
  const owner = account;
  const code = owner?.referralCode;
  if (!code?.trim()) return;
  const [requestSnapshot, payoutSnapshot] = await Promise.all([
    getDocs(query(collection(db, "providerRequests"), where("referralCode", "==", code))),
    getDocs(query(collection(db, "referralPayouts"), where("referralCode", "==", code)))
  ]);
  if (account !== owner) return;
  registrations = requestSnapshot.docs.map(item => ({ ...item.data(), id:item.id })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  payouts = payoutSnapshot.docs.map(item => ({ id:item.id, ...item.data() })).sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  $("#referral-registrations-count").textContent = registrations.length.toLocaleString("en-US");
  $("#referral-approved-count").textContent = registrations.filter(item => item.status === "approved").length.toLocaleString("en-US");
  $("#referral-pending-count").textContent = registrations.filter(item => item.status === "pending").length.toLocaleString("en-US");
  $("#referral-paid-total").textContent = `${money(payouts.filter(isReferralPayoutPaid).reduce((sum, item) => sum + Number(item.amountUsd || 0), 0))} USD`;
  renderRegistrations();
  renderPayouts();
}

$("#referral-login").addEventListener("submit", async event => {
  event.preventDefault();
  $("#referral-login-status").textContent = "جارٍ تسجيل الدخول…";
  try { await signInWithEmailAndPassword(auth, $("#referral-email").value, $("#referral-password").value); }
  catch (error) { console.error(error); $("#referral-login-status").textContent = "البريد أو كلمة المرور غير صحيحة."; }
});
$("#referral-search").addEventListener("input", renderRegistrations);
$("#refresh-referral").addEventListener("click", loadReferralData);
$("#referral-logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async user => {
  activeDetails?.close();
  resetTeam();
  registrations = [];
  payouts = [];
  account = null;
  published.clear();
  $("#referral-registrations").replaceChildren();
  $("#referral-payouts").replaceChildren();
  $("#referral-search").value = "";
  if (!user) { $("#referral-dashboard").classList.add("hidden"); $("#referral-login").classList.remove("hidden"); return; }
  try {
    const snapshot = await getDoc(doc(db, "referralAccounts", user.uid));
    if (auth.currentUser?.uid !== user.uid) return;
    if (!snapshot.exists() || snapshot.data().isActive !== true || !snapshot.data().referralCode?.trim()) throw new Error("No referral access");
    account = snapshot.data();
    $("#referral-name").textContent = account.name || user.email || "حساب مندوب";
    $("#referral-code").textContent = account.referralCode;
    $("#referral-login").classList.add("hidden");
    $("#referral-dashboard").classList.remove("hidden");
    await loadReferralData();
  } catch (error) {
    console.error(error);
    $("#referral-login-status").textContent = "هذا الحساب غير مربوط بمندوب فعّال.";
    await signOut(auth);
  }
});

let activeDetails = null;

function requestUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch { return null; }
}

function openPendingDetails(id, memberId = "") {
  const owner = account;
  if (!owner?.referralCode || owner.isActive !== true) return;
  activeDetails?.close();
  const dialog = make("dialog", "referral-details");
  activeDetails = dialog;
  dialog.dir = "rtl";
  dialog.setAttribute("aria-label", "تفاصيل الطلب");
  const header = make("header");
  const close = make("button", "secondary-button", "إغلاق");
  close.type = "button";
  close.onclick = () => dialog.close();
  header.append(make("strong", null, "تفاصيل الطلب"), close);
  const body = make("div", "referral-body", "جارٍ التحقق من الطلب…");
  body.setAttribute("aria-live", "polite");
  dialog.append(header, body);
  document.body.append(dialog);
  dialog.showModal();

  const unavailable = () => {
    body.textContent = "لم يعد الطلب متاحاً للمراجعة أو تعذّر التحقق من الصلاحية. حدّث القائمة.";
  };
  if (memberId) {
    dialog.onclose = () => {
      dialog.remove();
      if (activeDetails === dialog) activeDetails = null;
    };
    teamQuery({memberId, requestId:id}).then(({data}) => {
      if (dialog.open && account === owner && activeDetails === dialog) renderPendingDetails(body, data, true);
    }).catch(unavailable);
    return;
  }
  const unsubscribe = onSnapshot(doc(db, "providerRequests", id), {includeMetadataChanges:true}, snapshot => {
    if (!dialog.open || account !== owner) return;
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
      body.textContent = "بانتظار الاتصال للتحقّق من الطلب…";
      return;
    }
    const item = snapshot.data();
    if (item?.status !== "pending" || item.referralCode !== owner.referralCode) return unavailable();
    renderPendingDetails(body, item);
  }, unavailable);
  dialog.onclose = () => {
    unsubscribe();
    dialog.remove();
    if (activeDetails === dialog) activeDetails = null;
  };
}

function renderPendingDetails(body, item, team = false) {
  const title = make("div", "referral-person");
  const photo = requestUrl(item.imageUrl);
  if (photo?.hostname === "firebasestorage.googleapis.com" && photo.protocol === "https:") {
    const image = make("img");
    image.alt = "";
    image.onerror = () => image.remove();
    image.src = photo.href;
    title.append(image);
  }
  title.append(make("h2", null, item.name));
  const actions = make("div", "referral-contact");
  const grid = make("dl");
  body.replaceChildren(title, actions, grid);
  function link(label, href) {
    const a = make("a", null, label);
    a.href = href;
    if (href.startsWith("http")) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
    return a;
  }
  function field(label, value) {
    if (!value) return;
    const box = make("div");
    const dd = make("dd");
    dd.dir = "auto";
    dd.append(value);
    box.append(make("dt", null, label), dd);
    grid.append(box);
    return dd;
  }
  function directoryLabel(label, collectionName, id) {
    if (typeof id !== "string" || !id || id.includes("/")) return;
    const dd = field(label, id);
    getDoc(doc(db, collectionName, id)).then(s => {
      dd.textContent = s.data()?.nameAr || s.data()?.nameEn || id;
    }).catch(() => {}); // An archived entry may only be readable by admins.
  }
  if (item.phone) actions.append(link("اتصل الآن", phoneHref(item.phone)));
  const whatsapp = whatsappHref(item.whatsapp);
  if (whatsapp) actions.append(link("مراسلة واتساب", whatsapp));
  field("الهاتف", item.phone);
  field("واتساب", item.whatsapp);
  field("البريد الإلكتروني", item.email && link(item.email, "mailto:" + encodeURIComponent(item.email).replace("%40","@")));
  field("رقم الطلب", item.paymentReference);
  directoryLabel("المنطقة", "regions", item.regionId);
  directoryLabel("البلدة", "towns", item.townId);
  directoryLabel("الفئة", "categories", item.categoryId);
  for (const id of item.specialtyIds || []) directoryLabel("الاختصاص", "specialties", id);
  field("العنوان", item.address);
  field("نبذة عن الخدمة", item.description);
  if (Array.isArray(item.providedItems)) field("المنتجات والخدمات", item.providedItems.join("\n"));
  for (const [key, label] of Object.entries({
    googleMapsUrl:"خرائط Google", websiteUrl:"الموقع الإلكتروني", facebookUrl:"فيسبوك",
    instagramUrl:"إنستغرام", youtubeUrl:"يوتيوب", tiktokUrl:"تيك توك"
  })) {
    const url = requestUrl(item[key]);
    if (url) field(label, link(url.href, url.href));
  }
  field("تاريخ التسجيل", dateLabel(item.createdAt));
  field("كود الخصم", item.referralCode);
  if (team) return;
  field("رسم الاشتراك", money(item.feeUsd ?? 15) + " USD");
  if (item.listingYears) field("مدة الاشتراك بالسنوات", String(item.listingYears));
  field("وصف التحويل", item.paymentDescription);
}

const teamQuery = httpsCallable(getFunctions(app), "teamCustomers");
let teamVersion = 0;
let customers = [];
function resetTeam() {
  teamVersion++;
  customers = [];
  $("#team-customers").hidden = true;
  $("#team-member").replaceChildren();
  $("#team-list").replaceChildren();
  $("#team-filter").value = "";
  $("#team-summary").textContent = "";
}
function renderTeam() {
  const term = $("#team-filter").value.trim().toLowerCase();
  const memberId = $("#team-member").value;
  const items = customers.filter(c => c.name.toLowerCase().includes(term));
  $("#team-summary").textContent = "التسجيلات: " + items.length + " · مقبولة: " + items.filter(c => c.status === "approved").length;
  const list = $("#team-list");
  list.replaceChildren();
  for (const item of items) {
    const row = make("article","finance-row");
    const button = make("button","plain-button","عرض تفاصيل الطلب");
    button.type = "button";
    button.onclick = () => openPendingDetails(item.id, memberId);
    row.append(info("الاسم أو البزنس",item.name),info("الحالة",statusLabel(item.status)),info("تاريخ التسجيل",dateLabel(item.createdAt)),button);
    list.append(row);
  }
}
async function loadCustomers() {
  const version = ++teamVersion;
  activeDetails?.close();
  customers = [];
  $("#team-filter").value = "";
  $("#team-list").replaceChildren();
  $("#team-summary").textContent = "جارٍ تحميل زبائن المندوب…";
  try {
    const {data} = await teamQuery({memberId:$("#team-member").value});
    if (version !== teamVersion) return;
    customers = data;
    renderTeam();
  } catch {
    if (version === teamVersion) $("#team-summary").textContent = "تعذّر التحقق من صلاحية الوصول. حدّث القائمة.";
  }
}
async function loadTeam() {
  resetTeam();
  if (!account || account.leaderUid) return;
  const version = teamVersion;
  try {
    const {data} = await teamQuery({});
    if (version !== teamVersion || !data.length) return;
    for (const m of data) $("#team-member").add(new Option(m.name + " (" + m.code + ")",m.id));
    $("#team-customers").hidden = false;
    await loadCustomers();
  } catch (error) {
    if (version === teamVersion && account?.memberCount && error.code !== "functions/permission-denied") {
      $("#team-customers").hidden = false;
      $("#team-summary").textContent = "تعذّر تحميل الفريق. حاول التحديث.";
    }
  }
}
$("#team-member").addEventListener("change",loadCustomers);
$("#team-filter").addEventListener("input",renderTeam);
