import { commissionEditor } from "./commission-editor.js?v=2";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { doc, getDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js";
import { auth } from "./auth.js";
import { app, db } from "./firebase.js";
import { getAllProviderRequestsAdmin } from "./services/provider-requests-service.js";
import { getReferralPayoutsAdmin, isReferralPayoutPaid, saveReferralSettlementAdmin } from "./services/referral-payouts-service.js?v=10.1.4";
import { createReferralAccountAdmin, archiveReferralAccountAdmin, restoreReferralAccountAdmin, getReferralAccountsAdmin, setReferralAccountActiveAdmin, updateReferralAccountAdmin } from "./services/referral-accounts-service.js?v=11.4";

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
let selectedReferralCode = null;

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
  const changes = [];
  const normalizeItems = (items, collectionName, idKey = "id") => items.forEach(item => {
    const current = String(item.referralCode || "").trim();
    const normalized = current.toUpperCase();
    if (!current || current === normalized) return;
    batch.update(doc(db, collectionName, item[idKey]), { referralCode:normalized });
    changes.push([item, normalized]);
  });
  normalizeItems(requests, "providerRequests");
  normalizeItems(payouts, "referralPayouts");
  normalizeItems(referralAccounts, "referralAccounts", "uid");
  if (!changes.length) return;
  await batch.commit();
  changes.forEach(([item, normalized]) => { item.referralCode = normalized; });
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
  $("#referral-count").textContent = referralGroups().filter(g => !g.account?.archivedAt).length.toLocaleString("en-US");
}

function registrationSettlement(registration, group, payout) {
  const form = make("form");
  form.id = "settlement-" + registration.id;
  const paid = Boolean(payout && isReferralPayoutPaid(payout));
  const amount = make("input");
  Object.assign(amount, { type:"number", min:"0.01", max:"1000000", step:"0.01", required:true, value:payout?.amountUsd ?? "" });
  amount.setAttribute("aria-label", "المبلغ بالدولار");
  const note = make("input");
  Object.assign(note, { name:"note", maxLength:300, value:payout?.note || "" });
  note.setAttribute("aria-label", "ملاحظة");
  const status = make("span", paid ? "settlement-paid" : "settlement-unpaid");
  if (paid) {
    const check = make("span", null, "✓");
    check.setAttribute("aria-hidden", "true");
    status.append(check, "تم الدفع");
  } else {
    status.textContent = "لم يُدفع";
  }
  for (const field of [amount, note]) field.setAttribute("form", form.id);
  const submit = make("button", "secondary-button", paid ? "Update" : "حفظ");
  submit.type = "submit";
  const feedback = make("small");
  feedback.setAttribute("role", "status");
  form.append(submit, feedback);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "";
    try {
      await saveReferralSettlementAdmin({ requestId:registration.id, referralCode:group.code, amountUsd:Number(amount.value), note:note.value, status:"paid", adminUid:currentAdmin.uid });
      feedback.textContent = "تم الحفظ.";
      await loadFinance(registration.id);
    } catch (error) {
      console.error(error);
      feedback.textContent = error.code === "permission-denied" ? "تعذّر الحفظ: صلاحية الكتابة مرفوضة." : (error.message || "تعذّر حفظ الدفعة.");
    } finally {
      submit.disabled = false;
    }
  });
  return tableRow([registration.name, registration.paymentReference, amount, note, status, form], "referral-settlement");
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

function tableRow(values, className) {
  const row = make("tr", className);
  values.forEach(value => {
    const cell = make("td");
    cell.append(value instanceof Node ? value : value || "—");
    row.append(cell);
  });
  return row;
}

function table(headers, rows) {
  const wrap = make("div", "referral-table-wrap");
  const element = make("table", "referral-table");
  const head = element.createTHead().insertRow();
  headers.forEach(label => {
    const cell = make("th", null, label);
    cell.scope = "col";
    head.append(cell);
  });
  element.createTBody().append(...rows);
  wrap.append(element);
  return wrap;
}

function referralPasswordEditor(account) {
  const panel = make("details");
  panel.append(make("summary", null, "تغيير كلمة مرور المندوب"));
  const form = make("form", "item-actions");
  const label = make("label", "field", "كلمة المرور الجديدة");
  const password = make("input");
  Object.assign(password, { type:"password", required:true, minLength:8, maxLength:128, autocomplete:"new-password" });
  label.append(password);
  const save = make("button", "secondary-button", "حفظ كلمة المرور");
  save.type = "submit";
  const copy = make("button", "plain-button", "نسخ كلمة المرور الجديدة");
  copy.type = "button";
  copy.hidden = true;
  const feedback = make("span");
  feedback.setAttribute("role", "status");
  let savedPassword = "";
  panel.addEventListener("toggle", () => {
    if (panel.open) return;
    savedPassword = "";
    copy.hidden = true;
    form.reset();
    feedback.textContent = "";
  });
  copy.addEventListener("click", async () => {
    if (!savedPassword) return;
    try {
      await navigator.clipboard.writeText(savedPassword);
      feedback.textContent = "تم النسخ. فيك تبعتها للمندوب.";
    } catch {
      feedback.textContent = "تعذّر النسخ من المتصفح.";
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentAdmin || auth.currentUser?.uid !== currentAdmin.uid) return;
    const newPassword = password.value;
    if (newPassword.trim().length < 8) {
      feedback.textContent = "أدخل كلمة مرور من 8 أحرف على الأقل.";
      return;
    }
    save.disabled = true;
    savedPassword = "";
    copy.hidden = true;
    feedback.textContent = "جارٍ تحديث كلمة المرور…";
    try {
      const setPassword = httpsCallable(getFunctions(app), "setReferralPassword");
      await setPassword({ uid:account.uid, password:newPassword });
      form.reset();
      if (!panel.open) return;
      savedPassword = newPassword;
      copy.hidden = false;
      feedback.textContent = "تم تحديث كلمة المرور.";
    } catch (error) {
      if (!panel.open) return;
      feedback.textContent = ({
        "functions/permission-denied":"حسابك لا يملك صلاحية تغيير كلمة المرور لهذا المندوب.",
        "functions/not-found":"تعذّر العثور على حساب المندوب.",
        "functions/invalid-argument":"كلمة المرور غير صالحة."
      })[error.code] || "تعذّر تغيير كلمة المرور. حاول مجدداً.";
    } finally {
      save.disabled = false;
    }
  });
  form.append(label, save, copy, feedback);
  panel.append(form);
  return panel;
}

const teamText = (ar, en) => document.documentElement.lang === "en" ? en : ar;
const leaderTitle = () => teamText("قائد فريق", "Team leader");
const memberTitle = () => teamText("مندوب تابع", "Sales representative");
const teamSize = uid => referralAccounts.filter(item => item.leaderUid === uid).length;
const accountLabel = item => item.name + " (" + item.referralCode + ")";
function teamSummary(account) {
  if (!account) return "—";
  if (account.archivedAt) return teamText("مؤرشف", "Archived");
  if (!account.leaderUid) return leaderTitle() + " · " + teamText("حجم الفريق", "Team size") + " " + teamSize(account.uid);
  const leader = referralAccounts.find(item => item.uid === account.leaderUid);
  return memberTitle() + " · " + (leader ? accountLabel(leader) : teamText("قائد غير متاح", "Unavailable leader"));
}

function teamControls(form, account = {}) {
  const role = make("select"), leader = make("select");
  role.name = "teamRole";
  leader.name = "leaderUid";
  role.add(new Option(leaderTitle(), "leader"));
  role.add(new Option(memberTitle(), "member"));
  role.value = account.leaderUid ? "member" : "leader";
  const roleLabel = make("label"), leaderLabel = make("label");
  roleLabel.append(make("span", null, teamText("نوع المندوب", "Role")), role);
  leaderLabel.append(make("span", null, leaderTitle()), leader);
  const note = make("small", "team-note");
  roleLabel.append(note);
  form.insertBefore(roleLabel, form.querySelector("button"));
  roleLabel.after(leaderLabel);
  function sync() {
    const member = role.value === "member";
    leaderLabel.hidden = !member;
    leader.required = member;
    leader.disabled = !member;
    const blocked = account.uid && teamSize(account.uid) > 0;
    role.options[1].disabled = Boolean(blocked);
    note.textContent = blocked ? teamText("انقل أعضاء الفريق قبل تغيير النوع.", "Move team members before changing role.")
      : member && leader.options.length < 2 ? teamText("أضف قائد فريق مفعّلاً أولاً.", "Add an active leader first.") : "";
  }
  role.addEventListener("change", sync);
  function refresh() {
    const current = leader.value || account.leaderUid || "";
    leader.replaceChildren(new Option(teamText("اختر قائد الفريق", "Choose a team leader"), ""));
    for (const item of referralAccounts) {
      if (item.uid === account.uid || item.leaderUid || (!item.isActive && item.uid !== account.leaderUid)) continue;
      leader.add(new Option(accountLabel(item) + (item.isActive ? "" : teamText(" · موقوف", " · inactive")), item.uid));
    }
    leader.value = current;
    if (leader.selectedIndex < 0) leader.selectedIndex = 0;
    sync();
  }
  refresh();
  return {refresh, value:() => role.value === "member" ? leader.value : "", lock:locked => {
    role.disabled = locked;
    leader.disabled = locked || role.value !== "member";
  }};
}

function referralProfileEditor(account) {
  const panel = make("details");
  panel.append(make("summary", null, "تعديل معلومات المندوب"));
  const form = make("form", "referral-account-form");
  const fields = [
    ["name", "اسم المندوب", "input", 100],
    ["region", "المنطقة", "input", 100],
    ["notes", "ملاحظات الإدارة", "textarea", 500],
    ["whishPhone", teamText("رقم Whish Money (اختياري)", "Whish Money number (optional)"), "input", 30]
  ].map(([key, title, tag, maxLength]) => {
    const label = make("label");
    const field = make(tag);
    Object.assign(field, { name:key, maxLength, value:account[key] ?? "" });
    label.append(make("span", null, title), field);
    form.append(label);
    return field;
  });
  const team = teamControls(form, account);
  const rates = commissionEditor(form, account);
  fields[0].required = true;
  fields[1].placeholder = "مثال: بيروت، الحمرا";
  fields[2].rows = 3;
  Object.assign(fields[3], {type:"tel", dir:"ltr", autocomplete:"off"});
  const save = make("button", "secondary-button", "حفظ التعديلات");
  save.type = "submit";
  const feedback = make("p", "form-status");
  feedback.setAttribute("role", "status");
  form.append(save, feedback);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (save.disabled || !currentAdmin || auth.currentUser?.uid !== currentAdmin.uid) return;
    const changes = Object.fromEntries(fields.map(field => [field.name, field.value.trim()]));
    changes.leaderUid = team.value();
    changes.commissions = rates.read();
    if (!form.reportValidity()) return;
    rates.lock(true);
    team.lock(true);
    for (const field of fields) field.disabled = true;
    save.disabled = true;
    feedback.textContent = "جارٍ الحفظ…";
    try {
      const profile = await updateReferralAccountAdmin(account.uid, {...changes, previousLeaderUid:account.leaderUid});
      Object.assign(account, changes, profile, { updatedAt:new Date() });
      creationTeam.refresh();
      if (panel.isConnected) {
        renderReferrals(undefined, true);
        $("#referral-details summary")?.focus();
      }
    } catch (error) {
      console.error(error);
      feedback.textContent = error.code ? "تعذّر حفظ التعديلات. حاول مجدداً." : error.message;
    } finally {
      rates.lock(false);
      team.lock(false);
      for (const field of fields) field.disabled = false;
      save.disabled = false;
    }
  });
  panel.append(form);
  return panel;
}

function archiveButton(account) {
  const button = make("button", "plain-button", teamText("أرشفة المندوب", "Archive representative"));
  button.type = "button";
  if (account.archivedAt) {
    button.textContent = teamText("استعادة من الأرشيف", "Restore from archive");
    button.onclick = async () => {
      if (!confirm(teamText(`استعادة ${accountLabel(account)}؟ سيعود إلى فريقه السابق إن كان متاحاً. يبقى الدخول موقوفاً حتى تفعّله.`,
        `Restore ${accountLabel(account)} to the previous team if available? Access will stay disabled until enabled.`))) return;
      button.disabled = true;
      try {
        const missingLeader = await restoreReferralAccountAdmin(account);
        showArchived = false;
        selectedReferralCode = account.referralCode;
        await loadFinance();
        if (missingLeader) alert(teamText("القائد السابق غير متاح. راجع الفريق قبل تفعيل الدخول.", "Previous leader unavailable. Review the team before enabling access."));
      } catch (error) {
        button.disabled = false;
        alert(error.code ? teamText("تعذّرت الاستعادة. حدّث الصفحة.", "Restore failed. Refresh the page.") : error.message);
      }
    };
    return button;
  }
  button.onclick = async () => {
    if (teamSize(account.uid)) return alert(teamText("انقل أعضاء الفريق قبل أرشفة القائد.", "Reassign team members first."));
    if (!confirm(teamText(`أرشفة ${accountLabel(account)}؟ سيتوقف دخوله إلى بوابة المندوبين ويُحفظ سجله في الأرشيف مع الزبائن والدفعات. يبقى البريد والرمز محجوزين.`,
      `Archive ${accountLabel(account)}? Portal access will stop. Customer and payment history will be archived. The email and code remain reserved.`))) return;
    button.disabled = true;
    try {
      await archiveReferralAccountAdmin(account);
      selectedReferralCode = null;
      await loadFinance();
    } catch (error) {
      button.disabled = false;
      alert(error.code ? "تعذّرت أرشفة المندوب. حدّث الصفحة وحاول مجدداً." : error.message);
    }
  };
  return button;
}

let showArchived = false;
function renderReferrals(savedRegistrationId, profileSaved = false) {
  const grid = $("#referrals-grid");
  const details = $("#referral-details");
  const all = referralGroups();
  const groups = all.filter(g => Boolean(g.account?.archivedAt) === showArchived);
  const archive = make("button", "plain-button", showArchived ? teamText("العودة للمندوبين", "Back to representatives") :
    teamText("أرشيف المندوبين", "Archived representatives") + " (" + (all.length - groups.length) + ")");
  archive.type = "button";
  archive.onclick = () => { showArchived = !showArchived; selectedReferralCode = null; renderReferrals(); };
  const paidTotal = group => group.payouts.filter(isReferralPayoutPaid).reduce((sum, item) => sum + (Number(item.amountUsd) || 0), 0);
  const accountStatus = account => account ? (account.isActive === true ? "مفعّل" : "موقوف") : "غير مربوط";
  const rows = groups.map(group => {
    const button = make("button", "secondary-button", "عرض التفاصيل");
    button.type = "button";
    button.addEventListener("click", () => {
      selectedReferralCode = group.code;
      renderReferrals();
      details.querySelector("h3").focus();
    });
    const phone = make("bdi", null, group.account?.whishPhone || "—");
    phone.dir = "ltr";
    return tableRow([group.account?.name, group.code, phone, teamSummary(group.account), group.account?.email, group.account?.region, accountStatus(group.account),
      String(group.requests.length), money(paidTotal(group)) + " USD", button]);
  });
  grid.replaceChildren(archive, rows.length ? table(["اسم المندوب", "الرمز", "Whish Money", teamText("النوع والفريق", "Role and team"), "البريد", "المنطقة", "حالة الدخول", "التسجيلات", "المدفوع", "التفاصيل"], rows)
    : make("p", "finance-empty", "لا يوجد مندوبون بعد."));
  const group = groups.find(item => item.code === selectedReferralCode);
  grid.hidden = Boolean(group);
  details.hidden = !group;
  details.replaceChildren();
  if (!group) return;
  const back = make("button", "plain-button", "العودة إلى جدول المندوبين");
  back.type = "button";
  back.addEventListener("click", () => {
    selectedReferralCode = null;
    renderReferrals();
    grid.querySelector("button")?.focus();
  });
  const title = make("h3", null, group.account?.name || group.code);
  title.tabIndex = -1;
  const card = make("article", "referral-ledger-card");
  const values = make("div", "ledger-values");
  values.append(info("رمز المندوب", group.code), info(teamText("النوع والفريق", "Role and team"), teamSummary(group.account)), info("البريد الإلكتروني", group.account?.email),
    info("المنطقة", group.account?.region), info("ملاحظات الإدارة", group.account?.notes, "referral-profile-notes"),
    info("حالة الدخول", accountStatus(group.account)), info("تاريخ إنشاء الحساب", dateLabel(group.account?.createdAt)),
    info("آخر تحديث للحساب", dateLabel(group.account?.updatedAt)),
    info("عدد التسجيلات", String(group.requests.length)), info("المدفوع للمندوب", money(paidTotal(group)) + " USD"),
    info("المحصّل من تسجيلاته", money(group.requests.reduce((sum, item) => sum + (Number(item.amountReceivedUsd) || 0), 0)) + " USD"));
  const accountAction = make("button", "secondary-button", group.account ? (group.account.isActive ? "إيقاف الدخول" : "تفعيل الدخول") : "إنشاء حساب دخول");
  accountAction.type = "button";
  accountAction.addEventListener("click", () => toggleReferralAccount(group));
  const phone = group.account?.whishPhone;
  const whish = info("Whish Money", phone);
  whish.querySelector("strong").dir = "ltr";
  if (phone) {
    const copy = make("button", "plain-button", teamText("نسخ الرقم", "Copy number"));
    copy.type = "button";
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(phone); copy.textContent = teamText("تم النسخ", "Copied"); }
      catch { prompt("Whish Money", phone); }
    };
    whish.append(copy);
  }
  values.append(whish);
  card.append(title, values);
  if (!showArchived) {
    card.append(accountAction);
    if (group.account) card.append(referralProfileEditor(group.account), referralPasswordEditor(group.account));
  }
  if (group.account) card.append(archiveButton(group.account));
  if (profileSaved) {
    const notice = make("p", "form-status", "تم حفظ معلومات المندوب.");
    notice.setAttribute("role", "status");
    card.append(notice);
  }
  const byRequest = new Map(group.payouts.filter(item => item.requestId).map(item => [item.requestId, item]));
  details.append(back, card, make("h4", null, "التسجيلات ومحاسبة المندوب"));
  if (!group.requests.length) {
    details.append(make("p", "finance-empty", "لا توجد تسجيلات مرتبطة بهذا المندوب."));
    return;
  }
  details.append(table(["الاسم أو البزنس", "رقم الطلب", "المبلغ (USD)", "الملاحظة", "حالة الدفع", "الحفظ"],
    group.requests.map(item => registrationSettlement(item, group, byRequest.get(item.id)))));
  if (savedRegistrationId) {
    document.getElementById("settlement-" + savedRegistrationId)?.querySelector('[role="status"]').append("تم الحفظ.");
  }
}

function renderCollections() {
  const term = $("#finance-search").value.trim().toLocaleLowerCase("ar");
  const settlements = new Map(payouts.filter(item => item.requestId).map(item => [item.requestId, item]));
  const items = approvedRequests().map(request => {
    const settlement = settlements.get(request.id);
    const matchesCode = settlement?.referralCode === String(request.referralCode || "").trim().toUpperCase();
    return { request, settlement: matchesCode ? settlement : null };
  }).filter(({ request, settlement }) => [
    request.name, request.paymentReference, request.referralCode, request.phone, request.paymentDescription, settlement?.note
  ].join(" ").toLocaleLowerCase("ar").includes(term));
  const list = $("#collections-list");
  list.replaceChildren();
  $("#collections-count").textContent = `${items.length.toLocaleString("en-US")} سجل`;
  if (!items.length) return list.append(make("div", "finance-empty", "لا توجد تحصيلات مطابقة."));
  items.forEach(({ request: item, settlement }) => {
    const paid = settlement && isReferralPayoutPaid(settlement);
    const row = make("article", "finance-row collection-detail-row");
    const notes = make("div", "collection-notes");
    notes.append(info("وصف تحويل الزبون", item.paymentDescription), info("ملاحظة دفعة المندوب", settlement?.note));
    row.append(
      info("المسجّل", item.name),
      info("المقبوض من الزبون", `${money(item.amountReceivedUsd)} USD`, "finance-positive"),
      info("المدفوع للمندوب", paid ? `${money(settlement.amountUsd)} USD` : (item.referralCode ? "لم تُسجّل دفعة" : "بدون مندوب")),
      info("رمز المندوب", item.referralCode || "بدون مندوب"),
      info("رقم الطلب", item.paymentReference),
      info("تاريخ القبول", dateLabel(item.reviewedAt || item.createdAt)),
      notes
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

async function loadFinance(savedRegistrationId) {
  $("#collections-list").replaceChildren(make("div", "finance-empty", "جارٍ تحميل السجل المالي…"));
  try {
    [requests, payouts, referralAccounts] = await Promise.all([getAllProviderRequestsAdmin(), getReferralPayoutsAdmin(), getReferralAccountsAdmin()]);
    try {
      await normalizeStoredReferralCodes();
    } catch (error) {
      console.error("تعذر توحيد رموز المندوبين القديمة.", error);
    }
    creationTeam.refresh();
    renderSummary();
    renderReferrals(savedRegistrationId);
    renderCollections();
    renderPayouts();
  } catch (error) {
    console.error(error);
    $("#collections-list").replaceChildren(make("div", "notice notice-error", "تعذر تحميل السجل المالي. تأكد من نشر قواعد Firestore الجديدة."));
  }
}

$("#finance-search").addEventListener("input", renderCollections);
const whishLabel = make("label");
const newPhone = make("input");
Object.assign(newPhone, {type:"tel", dir:"ltr", autocomplete:"off", maxLength:30, id:"new-referral-whish"});
whishLabel.append(make("span", null, teamText("رقم Whish Money (اختياري)", "Whish Money number (optional)")), newPhone);
$("#new-referral-region").closest("label").before(whishLabel);
const creationTeam = teamControls($("#create-referral-form"));
const creationRates = commissionEditor($("#create-referral-form"));
$("#new-referral-code").addEventListener("input", event => { event.target.value = event.target.value.toUpperCase(); });
$("#create-referral-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = $("#create-referral-button"), status = $("#create-referral-status");
  if (button.disabled || !currentAdmin || auth.currentUser?.uid !== currentAdmin.uid) return;
  button.disabled = true;
  status.textContent = "جارٍ إنشاء الحساب…";
  try {
    const code = $("#new-referral-code").value.trim().toUpperCase();
    if (referralAccounts.some(item => item.referralCode?.trim().toUpperCase() === code)) throw new Error("رمز المندوب مستخدم مسبقاً.");
    await createReferralAccountAdmin({
      leaderUid:creationTeam.value(), commissions:creationRates.read(),
      whishPhone:newPhone.value,
      name:$("#new-referral-name").value, referralCode:$("#new-referral-code").value,
      email:$("#new-referral-email").value, password:$("#new-referral-password").value,
      region:$("#new-referral-region").value, notes:$("#new-referral-notes").value
    });
    status.textContent = "تم إنشاء الحساب. أعطِ المندوب البريد وكلمة المرور ورابط بوابة المندوب.";
    form.reset();
    creationTeam.refresh();
    await loadFinance();
  } catch (error) {
    console.error(error);
    status.textContent = error?.code === "auth/email-already-in-use" ? "هذا البريد مستخدم مسبقاً." : (error?.message || "تعذر إنشاء الحساب.");
  } finally { button.disabled = false; }
});
$("#refresh-finance").addEventListener("click", () => loadFinance());
$("#logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async user => {
  currentAdmin = null;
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
