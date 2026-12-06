import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { doc, getDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { auth } from "./auth.js";
import { db } from "./firebase.js";
import { getAllProviderRequestsAdmin } from "./services/provider-requests-service.js";
import { getReferralPayoutsAdmin, isReferralPayoutPaid, saveReferralSettlementAdmin } from "./services/referral-payouts-service.js?v=10.1.3";
import { createReferralAccountAdmin, getReferralAccountsAdmin, setReferralAccountActiveAdmin } from "./services/referral-accounts-service.js";

const $ = selector => document.querySelector(selector);
const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};
const money = value => (Number(value) || 0).toLocaleString("en-US", { minimumFractionDigits:2, maximumFractionDigits:2 });
let currentAdmin = null;
let requests = [];
let payouts = [];
let referralAccounts = [];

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

function approvedRequests() {
  return requests.filter(item => item.status === "approved");
}

async function normalizeStoredReferralCodes() {
  const batch = writeBatch(db);
  let changed = false;
  const normalizeItems = (items, collectionName, idKey = "id") => items.forEach(item => {
    const current = String(item.referralCode || "").trim();
    const normalized = current.toUpperCase();
    if (!current || current === normalized) return;
    batch.update(doc(db, collectionName, item[idKey]), { referralCode:normalized });
    item.referralCode = normalized;
    changed = true;
  });
  normalizeItems(requests, "providerRequests");
  normalizeItems(payouts, "referralPayouts");
  normalizeItems(referralAccounts, "referralAccounts", "uid");
  if (changed) await batch.commit();
}

function referralGroups() {
  const groups = new Map();
  const get = code => {
    const key = String(code || "").trim().toUpperCase();
    if (!key) return null;
    if (!groups.has(key)) groups.set(key, { code:key, requests:[], payouts:[], account:null });
    return groups.get(key);
  };
  requests.forEach(item => { const group = get(item.referralCode); if (group) group.requests.push(item); });
  payouts.forEach(item => { const group = get(item.referralCode); if (group) group.payouts.push(item); });
  referralAccounts.forEach(item => { const group = get(item.referralCode); if (group) group.account = item; });
  return [...groups.values()].sort((a, b) => a.code.localeCompare(b.code, "en"));
}

function renderSummary() {
  const approved = approvedRequests();
  const collected = approved.reduce((sum, item) => sum + (Number(item.amountReceivedUsd) || 0), 0);
  const paid = payouts.filter(isReferralPayoutPaid).reduce((sum, item) => sum + (Number(item.amountUsd) || 0), 0);
  $("#collected-total").textContent = `${money(collected)} USD`;
  $("#collection-count").textContent = approved.filter(item => Number(item.amountReceivedUsd) > 0).length.toLocaleString("en-US");
  $("#payout-total").textContent = `${money(paid)} USD`;
  $("#referral-count").textContent = referralGroups().length.toLocaleString("en-US");
}

function registrationSettlement(registration, group, payout) {
  const form = make("form", "finance-row referral-settlement");
  const amountLabel = make("label", "field", "مبلغ المندوب (USD)");
  const amount = make("input");
  Object.assign(amount, { type:"number", min:"0", max:"1000000", step:"0.01", value:payout?.amountUsd ?? "" });
  amountLabel.append(amount);
  const statusLabel = make("label", "field", "حالة المحاسبة");
  const status = make("select");
  for (const [value, label] of [["unpaid", "لم تتمّ المحاسبة"], ["paid", "تمّت المحاسبة"]]) {
    const option = make("option", null, label);
    option.value = value;
    status.append(option);
  }
  status.value = payout?.status || "unpaid";
  statusLabel.append(status);
  const submit = make("button", "secondary-button", "حفظ");
  submit.type = "submit";
  const feedback = make("small");
  feedback.setAttribute("role", "status");
  const actions = make("div");
  actions.append(submit, feedback);
  form.append(info("الاسم أو البزنس", registration.name), info("رقم الطلب", registration.paymentReference), amountLabel, statusLabel, actions);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "";
    try {
      await saveReferralSettlementAdmin({ requestId:registration.id, referralCode:group.code, amountUsd:Number(amount.value), status:status.value, adminUid:currentAdmin.uid });
      await loadFinance();
    } catch (error) {
      console.error(error);
      feedback.textContent = error.message || "تعذّر حفظ المحاسبة.";
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

function prepareReferralAccount(group) {
  $("#new-referral-code").value = group.code;
  $("#new-referral-name").focus();
  $("#create-referral-form").scrollIntoView({ behavior:"smooth", block:"center" });
}

async function toggleReferralAccount(group) {
  if (!group.account) return prepareReferralAccount(group);
  const next = group.account.isActive !== true;
  if (!confirm(`${next ? "تفعيل" : "إيقاف"} دخول المندوب ${group.code}؟`)) return;
  try { await setReferralAccountActiveAdmin(group.account.uid, next); await loadFinance(); }
  catch (error) { console.error(error); alert("تعذر تعديل حالة الحساب."); }
}

function renderReferrals() {
  const grid = $("#referrals-grid");
  const openGroups = new Set([...grid.querySelectorAll("details[open]")].map(item => item.dataset.code));
  grid.replaceChildren();
  const groups = referralGroups();
  if (!groups.length) return grid.append(make("div", "finance-empty providers-empty", "لا توجد رموز مندوبين مرتبطة بالتسجيلات بعد."));
  groups.forEach(group => {
    const collected = group.requests.reduce((sum, item) => sum + (Number(item.amountReceivedUsd) || 0), 0);
    const paid = group.payouts.filter(isReferralPayoutPaid).reduce((sum, item) => sum + (Number(item.amountUsd) || 0), 0);
    const card = make("article", "referral-ledger-card");
    card.append(make("h3", null, group.code));
    const values = make("div", "ledger-values");
    values.append(
      info("التسجيلات", group.requests.length.toLocaleString("en-US")),
      info("المحصّل من تسجيلاته", `${money(collected)} USD`),
      info("المدفوع له", `${money(paid)} USD`),
      info("آخر دفعة", dateLabel(group.payouts.filter(isReferralPayoutPaid).map(item => item.paidAt || item.createdAt).sort((a, b) => (b?.seconds || 0) - (a?.seconds || 0))[0])),
      info("دخول المندوب", group.account ? (group.account.isActive === true ? "مفعّل" : "موقوف") : "غير مربوط")
    );
    const toggleButton = make("button", group.account?.isActive === true ? "danger-button" : "secondary-button", group.account?.isActive === true ? "إيقاف الدخول" : "تفعيل الدخول");
    toggleButton.type = "button";
    toggleButton.addEventListener("click", () => toggleReferralAccount(group));
    const actions = make("div", "item-actions");
    if (group.account) actions.append(toggleButton);
    else {
      const createButton = make("button", "plain-button", "إنشاء حساب دخول");
      createButton.type = "button";
      createButton.addEventListener("click", () => prepareReferralAccount(group));
      actions.append(createButton);
    }
    card.append(values, actions);
    if (group.requests.length) {
      const settlements = make("details");
      settlements.dataset.code = group.code;
      settlements.open = openGroups.has(group.code);
      settlements.append(make("summary", null, "محاسبة التسجيلات"));
      const byRequest = new Map(group.payouts.filter(item => item.requestId).map(item => [item.requestId, item]));
      group.requests.forEach(item => settlements.append(registrationSettlement(item, group, byRequest.get(item.id))));
      card.append(settlements);
    }
    grid.append(card);
  });
}

function renderCollections() {
  const term = $("#finance-search").value.trim().toLocaleLowerCase("ar");
  const items = approvedRequests().filter(item => `${item.name} ${item.paymentReference || ""} ${item.referralCode || ""} ${item.phone || ""}`.toLocaleLowerCase("ar").includes(term));
  const list = $("#collections-list");
  list.replaceChildren();
  $("#collections-count").textContent = `${items.length.toLocaleString("en-US")} سجل`;
  if (!items.length) return list.append(make("div", "finance-empty", "لا توجد تحصيلات مطابقة."));
  items.forEach(item => {
    const row = make("article", "finance-row");
    row.append(
      info("المسجّل", item.name),
      info("المبلغ المقبوض", `${money(item.amountReceivedUsd)} USD`, "finance-positive"),
      info("رمز المندوب", item.referralCode || "بدون مندوب"),
      info("رقم الطلب", item.paymentReference),
      info("تاريخ القبول", dateLabel(item.reviewedAt || item.createdAt))
    );
    list.append(row);
  });
}

function renderPayouts() {
  const list = $("#payouts-list");
  list.replaceChildren();
  const paid = payouts.filter(isReferralPayoutPaid);
  $("#payouts-count").textContent = `${paid.length.toLocaleString("en-US")} دفعة`;
  if (!paid.length) return list.append(make("div", "finance-empty", "لم تُسجّل دفعات للمندوبين بعد."));
  paid.forEach(item => {
    const row = make("article", "finance-row");
    row.append(
      info("رمز المندوب", item.referralCode),
      info("المبلغ المدفوع", `${money(item.amountUsd)} USD`, "finance-positive"),
      info("التاريخ", dateLabel(item.paidAt || item.createdAt)),
      info("الاسم أو البزنس", item.registrationName || "دفعة سابقة غير مرتبطة بتسجيل"),
      info("الملاحظة", item.note),
      info("سجّلها", item.adminUid)
    );
    list.append(row);
  });
}

async function loadFinance() {
  $("#collections-list").replaceChildren(make("div", "finance-empty", "جارٍ تحميل السجل المالي…"));
  try {
    [requests, payouts, referralAccounts] = await Promise.all([getAllProviderRequestsAdmin(), getReferralPayoutsAdmin(), getReferralAccountsAdmin()]);
    await normalizeStoredReferralCodes();
    renderSummary();
    renderReferrals();
    renderCollections();
    renderPayouts();
  } catch (error) {
    console.error(error);
    $("#collections-list").replaceChildren(make("div", "notice notice-error", "تعذر تحميل السجل المالي. تأكد من نشر قواعد Firestore الجديدة."));
  }
}

$("#finance-search").addEventListener("input", renderCollections);
$("#new-referral-code").addEventListener("input", event => { event.target.value = event.target.value.toUpperCase(); });
$("#create-referral-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("#create-referral-button"), status = $("#create-referral-status");
  button.disabled = true;
  status.textContent = "جارٍ إنشاء الحساب…";
  try {
    await createReferralAccountAdmin({ name:$("#new-referral-name").value, referralCode:$("#new-referral-code").value, email:$("#new-referral-email").value, password:$("#new-referral-password").value });
    status.textContent = "تم إنشاء الحساب. أعطِ المندوب البريد وكلمة المرور ورابط بوابة المندوب.";
    form.reset();
    await loadFinance();
  } catch (error) {
    console.error(error);
    status.textContent = error?.code === "auth/email-already-in-use" ? "هذا البريد مستخدم مسبقاً." : (error?.message || "تعذر إنشاء الحساب.");
  } finally { button.disabled = false; }
});
$("#refresh-finance").addEventListener("click", loadFinance);
$("#logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async user => {
  const access = $("#access-card");
  const dashboard = $("#finance-dashboard");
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
    currentAdmin = user;
    access.classList.add("hidden");
    dashboard.classList.remove("hidden");
    $("#admin-email").textContent = user.email || "حساب إدارة";
    await loadFinance();
  } catch (error) {
    console.error(error);
    access.replaceChildren(make("p", null, "هذا الحساب لا يملك صلاحية الإدارة."));
    dashboard.classList.add("hidden");
    await signOut(auth);
  }
});
