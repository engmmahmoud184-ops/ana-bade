import { businessVideo } from "./business-video.js?v=1";
import { clearBusinessReport, loadBusinessReport } from "./admin-business.js?v=1";
import { reviewCollection } from "./collection-preview.js?v=1";
import { isProviderVisible } from "./listing-term.js";
import { renderHealth } from "./subscription-health.js?v=2";
import { openRequestEditor } from "./request-editor.js?v=11.6";
import { clearTraffic, loadTraffic } from "./admin-traffic.js";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js";
import { auth } from "./auth.js";
import { db } from "./firebase.js";
import { getAllProviderRequestsAdmin, approveProviderRequest, getPendingProviderRequests, rejectProviderRequest } from "./services/provider-requests-service.js?v=11.6";
import { addAlMarjTestRestaurantsAdmin, addRegionAdmin, addSpecialtyAdmin, addTownAdmin, getAllCategoriesAdmin, getAllSpecialtiesAdmin, getAllProvidersAdmin, getAllRegionsAdmin, getAllTownsAdmin, updateProviderAdmin, updateRegionAdmin, updateTownAdmin } from "./services/admin-data-service.js?v=10.1.0";
import { closeReportAdmin, getReportsAdmin } from "./services/reports-service.js";

const $=s=>document.querySelector(s), loginForm=$("#login-form"), dashboard=$("#dashboard"), loginStatus=$("#login-status");
let currentAdmin=null, pendingRequests=[], reports=[], providers=[], regions=[], towns=[], selectedRegion="";
const make=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
const button=(text,className,handler)=>{const el=make("button",className,text);el.type="button";el.addEventListener("click",handler);return el;};
const field=(label,value)=>{const el=make("div");el.append(make("span",null,label),make("strong",null,value||"—"));return el;};
const providedItemsBlock=item=>{const section=make("section","request-provided-items"),heading=make("div","request-provided-heading"),list=make("div","request-provided-list"),items=Array.isArray(item.providedItems)?item.providedItems.filter(Boolean):[];heading.append(make("strong",null,"المنتجات والخدمات التي يقدّمها"),make("span",null,`${items.length}/10 بنود`));if(items.length){items.forEach(value=>list.append(make("span","request-provided-chip",value)));}else{list.append(make("p","request-provided-empty","لم يضف مقدم الخدمة بنوداً اختيارية."));}section.append(heading,list);return section;};

document.querySelectorAll(".admin-tab").forEach(tab=>tab.addEventListener("click",()=>{document.querySelectorAll(".admin-tab").forEach(x=>x.classList.toggle("active",x===tab));document.querySelectorAll(".admin-panel").forEach(x=>x.classList.toggle("hidden",x.id!==tab.dataset.panel));if(tab.dataset.panel==="reports-panel"){reports.length?renderReports():loadReports();}if(tab.dataset.panel==="specialties-panel"){loadSpecialties();}if(tab.dataset.panel==="locations-panel"){regions.length?renderLocations():loadLocations();}}));
document.querySelectorAll("[data-refresh]").forEach(x=>x.addEventListener("click",loadRequests));

async function labelRequest(item){const refs=[doc(db,"regions",item.regionId),doc(db,"towns",item.townId),doc(db,"categories",item.categoryId),doc(db,"specialties",item.specialtyIds[0])];const [region,town,category,specialty]=await Promise.all(refs.map(x=>getDoc(x)));return {...item,placeLabel:`${town.data()?.nameAr||item.townId}، ${region.data()?.nameAr||item.regionId}`,categoryLabel:category.data()?.nameAr||item.categoryId,specialtyLabel:specialty.data()?.nameAr||item.specialtyIds[0]};}
async function loadRequests(){const list=$("#requests");list.replaceChildren(make("div","notice","جارٍ تحميل الطلبات…"));try{const items=await getPendingProviderRequests();pendingRequests=await Promise.all(items.map(labelRequest));renderFilteredRequests();}catch(error){console.error(error);list.replaceChildren(make("div","notice notice-error","تعذر تحميل الطلبات."));}}
function renderFilteredRequests(){const term=$("#request-search").value.trim().toLocaleLowerCase("ar"),items=pendingRequests.filter(x=>`${x.name} ${x.phone||""} ${x.address||""} ${x.email||""} ${x.websiteUrl||""} ${x.facebookUrl||""} ${x.instagramUrl||""} ${x.youtubeUrl||""} ${x.tiktokUrl||""} ${Array.isArray(x.providedItems)?x.providedItems.join(" "):""} ${x.placeLabel||""} ${x.paymentReference||""} ${x.paymentDescription||""} ${x.referralCode||""}`.toLocaleLowerCase("ar").includes(term));renderRequests(items);}
function renderRequests(items){const list=$("#requests");list.replaceChildren();$("#request-count").textContent=`${items.length} من أصل ${pendingRequests.length} طلب`;$("#requests-badge").textContent=pendingRequests.length;$("#stat-requests").textContent=pendingRequests.length;if(!items.length){list.append(make("div","notice",pendingRequests.length?"لا توجد نتائج مطابقة.":"لا توجد طلبات جديدة حالياً."));return;}items.forEach(item=>{const card=make("article","request-card"),head=make("div","request-head"),meta=make("div","request-meta"),actions=make("div","request-actions");head.append(make("h2",null,item.name),make("span","status-pill","بانتظار قرار الإدارة"));if(item.imageUrl){const image=make("img","request-image");image.src=item.imageUrl;image.alt=`صورة ${item.name}`;image.loading="lazy";card.append(image);}meta.append(field("رقم الطلب",item.paymentReference),field("وصف التحويل",item.paymentDescription),field("الهاتف",item.phone),field("واتساب",item.whatsapp),field("العنوان",item.address),field("Google Maps",item.googleMapsUrl),field("الموقع الإلكتروني",item.websiteUrl),field("البريد الإلكتروني",item.email),field("فيسبوك",item.facebookUrl),field("إنستغرام",item.instagramUrl),field("يوتيوب",item.youtubeUrl),field("تيك توك",item.tiktokUrl),field("كود الخصم",item.referralCode),field("رسم الاشتراك",(item.feeUsd ?? 15)+" USD"),field("المكان",item.placeLabel),field("الفئة",item.categoryLabel),field("الاختصاص",item.specialtyLabel));if(item.videoUrl){
  const video=businessVideo(item.videoUrl);
  if(video){
    const link=make("a","secondary-button","مراجعة الفيديو · "+video.name);
    link.href=video.original;link.target="_blank";link.rel="noopener noreferrer";actions.append(link);
  }else meta.append(field("الفيديو","رابط غير صالح، لن يظهر بالبروفايل"));
}
actions.append(button("تعديل الطلب","secondary-button",()=>openRequestEditor(item,loadRequests,{regions,towns})),button("تأكيد الدفع ونشر","plain-button",()=>review(item.id,"paid")),button("قبول بإعفاء خاص","secondary-button",()=>review(item.id,"campaign")),button("رفض","danger-button",()=>review(item.id,"reject")));card.prepend(head);card.append(meta,providedItemsBlock(item),make("p","request-description",item.description||"لا يوجد وصف إضافي."),actions);list.append(card);});}
async function review(id,decision){let amountReceivedUsd=0;if(decision==="paid"){
  const item=pendingRequests.find(item=>item.id===id);
  if(!item)return;
  const amount=await reviewCollection(item,"registration");
  if(amount===null)return;
  amountReceivedUsd=amount;
}else if(!confirm(decision==="campaign"?"هل تريد منح هذا الطلب إعفاءً خاصاً ونشره بمبلغ مقبوض 0 USD؟":"هل تريد رفض هذا الطلب؟"))return;
try{decision==="reject"?await rejectProviderRequest(id,currentAdmin.uid):await approveProviderRequest(id,currentAdmin.uid,decision,amountReceivedUsd);await Promise.all([loadRequests(),loadStats()]);}catch(error){console.error(error);alert(error?.message||"تعذر تنفيذ القرار.");}}
$("#request-search").addEventListener("input",renderFilteredRequests);
$("#seed-test-restaurants").addEventListener("click",async event=>{if(!confirm("إضافة ثلاثة مطاعم تجريبية فعّالة في المرج؟ الأرقام والعناوين تجريبية."))return;const control=event.currentTarget;control.disabled=true;$("#dashboard-status").textContent="جارٍ إضافة مطاعم الاختبار…";try{const count=await addAlMarjTestRestaurantsAdmin();$("#dashboard-status").textContent=`تمت إضافة ${count} مطاعم تجريبية في المرج. يمكنك الآن اختبار البحث.`;await loadStats();}catch(error){console.error(error);$("#dashboard-status").textContent="تعذرت إضافة مطاعم الاختبار. تحقق من صلاحيات الإدارة.";}finally{control.disabled=false;}});

async function loadReports(){const list=$("#reports-admin-list");list.replaceChildren(make("div","notice","جارٍ تحميل البلاغات…"));try{reports=(await getReportsAdmin()).filter(x=>x.status==="open");renderReports();}catch(error){console.error(error);list.replaceChildren(make("div","notice notice-error","تعذر تحميل البلاغات."));}}
function renderReports(){const labels={incorrect:"معلومات خاطئة",closed:"خدمة متوقفة",abuse:"إساءة أو نشاط مشبوه",privacy:"طلب خصوصية",other:"موضوع آخر"},list=$("#reports-admin-list");list.replaceChildren();$("#reports-count").textContent=`${reports.length} بلاغ مفتوح`;$("#reports-badge").textContent=reports.length;if(!reports.length){list.append(make("div","notice","لا توجد بلاغات مفتوحة."));return;}reports.forEach(item=>{const card=make("article","request-card"),head=make("div","request-head"),meta=make("div","request-meta"),actions=make("div","request-actions");head.append(make("h2",null,labels[item.type]||"بلاغ"),make("span","status-pill","مفتوح"));meta.append(field("الاسم",item.reporterName),field("التواصل",item.contact),field("الرابط",item.pageUrl));actions.append(button("تمت المعالجة","secondary-button",async()=>{try{await closeReportAdmin(item.id,currentAdmin.uid);reports=reports.filter(x=>x.id!==item.id);renderReports();}catch{alert("تعذر إغلاق البلاغ.");}}));card.append(head,meta,make("p","request-description",item.details),actions);list.append(card);});}

async function loadStats(){try{const [providerItems,regionItems,townItems]=await Promise.all([getAllProvidersAdmin(),getAllRegionsAdmin(),getAllTownsAdmin()]);providers=providerItems;regions=regionItems;towns=townItems;$("#stat-providers").textContent=providers.length;$("#stat-active").textContent=providers.filter(x=>isProviderVisible(x)).length;$("#stat-locations").textContent=`${regions.length} / ${towns.length}`;}catch(error){console.error(error);}}

async function loadLocations(){try{[regions,towns]=await Promise.all([getAllRegionsAdmin(),getAllTownsAdmin()]);selectedRegion=selectedRegion||regions[0]?.id||"";renderLocations();}catch(error){console.error(error);$("#regions-admin-list").replaceChildren(make("div","notice notice-error","تعذر تحميل المناطق والبلدات."));}}
function renderLocations(){const select=$("#town-region");select.replaceChildren(new Option("اختر المنطقة",""));regions.forEach(x=>select.add(new Option(x.nameAr,x.id)));const regionList=$("#regions-admin-list");regionList.replaceChildren();regions.forEach(item=>{const row=make("div",`compact-item ${item.id===selectedRegion?"selected":""}`),pick=button(item.nameAr,"compact-name",()=>{selectedRegion=item.id;renderLocations();}),actions=make("div","mini-actions");pick.append(make("small",null,item.nameEn));actions.append(button("تعديل","text-button",()=>editRegion(item)),button(item.isActive?"تعطيل":"تفعيل","text-button",()=>toggleRegion(item)));row.append(pick,actions);regionList.append(row);});const active=regions.find(x=>x.id===selectedRegion),townList=$("#towns-admin-list");$("#towns-title").textContent=active?`بلدات ${active.nameAr}`:"البلدات";townList.replaceChildren();const filtered=towns.filter(x=>x.regionId===selectedRegion);if(!filtered.length)townList.append(make("div","notice","لا توجد بلدات في هذه المنطقة."));filtered.forEach(item=>{const row=make("div","compact-item"),copy=make("div","compact-copy"),actions=make("div","mini-actions");copy.append(make("strong",null,item.nameAr),make("small",null,item.nameEn));actions.append(button("تعديل","text-button",()=>editTown(item)),button(item.isActive?"تعطيل":"تفعيل","text-button",()=>toggleTown(item)));row.append(copy,actions);townList.append(row);});}
async function editRegion(item){const nameAr=prompt("اسم المنطقة بالعربية",item.nameAr);if(nameAr===null||!nameAr.trim())return;const nameEn=prompt("اسم المنطقة بالإنجليزية",item.nameEn||"");if(nameEn===null)return;try{await updateRegionAdmin(item.id,{nameAr:nameAr.trim(),nameEn:nameEn.trim()});Object.assign(item,{nameAr:nameAr.trim(),nameEn:nameEn.trim()});renderLocations();}catch{alert("تعذر تعديل المنطقة.");}}
async function toggleRegion(item){try{await updateRegionAdmin(item.id,{isActive:!item.isActive});item.isActive=!item.isActive;renderLocations();}catch{alert("تعذر حفظ التغيير.");}}
async function editTown(item){const nameAr=prompt("اسم البلدة بالعربية",item.nameAr);if(nameAr===null||!nameAr.trim())return;const nameEn=prompt("اسم البلدة بالإنجليزية",item.nameEn||"");if(nameEn===null)return;try{await updateTownAdmin(item.id,{nameAr:nameAr.trim(),nameEn:nameEn.trim(),legacyKey:nameEn.trim()});Object.assign(item,{nameAr:nameAr.trim(),nameEn:nameEn.trim()});renderLocations();}catch{alert("تعذر تعديل البلدة.");}}
async function toggleTown(item){try{await updateTownAdmin(item.id,{isActive:!item.isActive});item.isActive=!item.isActive;renderLocations();}catch{alert("تعذر حفظ التغيير.");}}
$("#region-form").addEventListener("submit",async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{await addRegionAdmin({nameAr:$("#region-name-ar").value,nameEn:$("#region-name-en").value});event.target.reset();await loadLocations();}catch{alert("تعذر إضافة المنطقة.");}finally{submit.disabled=false;}});
$("#town-form").addEventListener("submit",async event=>{event.preventDefault();const submit=event.submitter;submit.disabled=true;try{await addTownAdmin({regionId:$("#town-region").value,nameAr:$("#town-name-ar").value,nameEn:$("#town-name-en").value});event.target.reset();await loadLocations();}catch{alert("تعذر إضافة البلدة.");}finally{submit.disabled=false;}});

loginForm.addEventListener("submit",async event=>{event.preventDefault();loginStatus.textContent="جارٍ تسجيل الدخول…";try{await signInWithEmailAndPassword(auth,$("#email").value,$("#password").value);}catch(error){console.error(error);loginStatus.textContent="بيانات الدخول غير صحيحة أو طريقة Email/Password غير مفعّلة.";}});
$("#logout").addEventListener("click",()=>signOut(auth));
let healthRun = 0;
function resetHealth() {
  healthRun++;
  $("#health-content").replaceChildren();
  $("#health-status").textContent = "";
  $("#health-refresh").disabled = false;
}
async function loadHealth() {
  const admin = currentAdmin;
  if (!admin || admin.uid !== auth.currentUser?.uid) return;
  resetHealth();
  const run = healthRun;
  const valid = () => run === healthRun && currentAdmin === admin && auth.currentUser?.uid === admin.uid;
  $("#health-refresh").disabled = true;
  $("#health-status").textContent = "جارٍ مطابقة الاشتراكات بسجلات القبض…";
  try {
    const data = await Promise.all([
      getAllProvidersAdmin(), getAllProviderRequestsAdmin(), getAllTownsAdmin(), getAllCategoriesAdmin(), getAllRegionsAdmin(),
      import("./services/referral-accounts-service.js?v=10.1.9").then(m => m.getReferralAccountsAdmin()),
      import("./services/referral-payouts-service.js?v=10.1.4").then(async m => (await m.getReferralPayoutsAdmin()).filter(m.isReferralPayoutPaid))
    ]);
    if (!valid()) return;
    const total = renderHealth($("#health-content"), ...data);
    $("#stat-active").textContent = total;
    $("#stat-providers").textContent = data[0].length;
    $("#health-status").textContent = "آخر تحديث " + new Date().toLocaleString("ar-LB");
  } catch (error) {
    if (valid()) $("#health-status").textContent = "تعذّر تحميل الإحصاءات. تحقّق من الاتصال والصلاحيات وأعد المحاولة.";
    console.error(error);
  } finally {
    if (valid()) $("#health-refresh").disabled = false;
  }
}
$("#health-refresh").addEventListener("click", loadHealth);
$('[data-panel="health-panel"]').addEventListener("click", loadHealth);
onAuthStateChanged(auth,async user=>{resetHealth();currentAdmin=null;dashboard.classList.add("hidden");clearTraffic();clearBusinessReport();if(!user){currentAdmin=null;dashboard.classList.add("hidden");loginForm.classList.remove("hidden");return;}try{const admin=await getDoc(doc(db,"admins",user.uid));if(auth.currentUser?.uid!==user.uid)return;if(!admin.exists()||admin.data().isActive!==true){loginStatus.textContent="هذا الحساب لا يملك صلاحية الإدارة.";await signOut(auth);return;}currentAdmin=user;if(!$("#business-panel").classList.contains("hidden"))void loadBusinessReport();if(!$("#health-panel").classList.contains("hidden"))void loadHealth();void loadTraffic();loginForm.classList.add("hidden");dashboard.classList.remove("hidden");$("#admin-email").textContent=user.email;await Promise.all([loadRequests(),loadReports(),loadStats()]);}catch(error){console.error(error);loginStatus.textContent="تعذر التحقق من صلاحية الإدارة.";await signOut(auth);}});

const specialtyForm = $("#specialty-admin-form");
const specialtySearch = $("#specialty-admin-search");
const specialtyStatus = $("#specialty-admin-status");
const specialtySubmit = specialtyForm.querySelector('button[type="submit"]');
const specialtyCategory = specialtyForm.elements.category;
let specialtyCategories = [];
let specialties = [];

const normalizeName = value => String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

function renderSpecialties() {
  const list = $("#specialties-admin-list");
  list.replaceChildren();
  $("#specialty-count").textContent = `${specialtyCategories.length} فئة · ${specialties.length} اختصاص`;
  const term = normalizeName(specialtySearch.value);
  const categories = new Map(specialtyCategories.map(category => [category.id, category]));
  const groups = new Map();
  for (const item of specialties) {
    const category = categories.get(item.categoryId);
    if (!normalizeName([item.nameAr,item.nameEn,category?.nameAr,category?.nameEn,item.categoryId].join(" ")).includes(term)) continue;
    if (!groups.has(item.categoryId)) groups.set(item.categoryId, []);
    groups.get(item.categoryId).push(item);
  }
  if (!groups.size) list.append(make("p", "notice", "لا توجد اختصاصات مطابقة."));
  for (const [id, items] of groups) {
    const branch = make("section", "request-card");
    branch.append(make("h3", null, categories.get(id)?.nameAr || id || "اختصاصات بلا فئة"));
    for (const item of items) {
      const row = make("div", "compact-item");
      const names = make("div", "compact-copy");
      const english = make("small", null, item.nameEn);
      english.lang = "en";
      names.append(make("strong", null, item.nameAr), english);
      row.append(names, make("span", "status-pill", item.isActive === true ? "ظاهر للزوار" : "مخفي"));
      branch.append(row);
    }
    list.append(branch);
  }
}

async function loadSpecialties() {
  specialtySubmit.disabled = true;
  const list = $("#specialties-admin-list");
  list.replaceChildren(make("p", "notice", "جارٍ تحميل الاختصاصات…"));
  try {
    const [categories, items] = await Promise.all([getAllCategoriesAdmin(), getAllSpecialtiesAdmin()]);
    specialtyCategories = categories;
    specialties = items;
    const selected = specialtyCategory.value;
    specialtyCategory.replaceChildren(new Option("اختر الفئة", ""));
    categories.forEach(category => specialtyCategory.add(new Option(category.nameAr, category.id)));
    specialtyCategory.value = categories.some(category => category.id === selected) ? selected : "";
    renderSpecialties();
    specialtySubmit.disabled = !categories.length;
  } catch (error) {
    console.error(error);
    list.replaceChildren(make("p", "notice notice-error", "تعذّر تحميل الاختصاصات."));
  }
}

specialtySearch.addEventListener("input", renderSpecialties);
specialtyForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentAdmin || specialtySubmit.disabled) return;
  const categoryId = specialtyCategory.value;
  const { nameAr, nameEn, active } = specialtyForm.elements;
  const siblings = specialties.filter(item => item.categoryId === categoryId);
  if (siblings.some(item => normalizeName(item.nameAr) === normalizeName(nameAr.value) || normalizeName(item.nameEn) === normalizeName(nameEn.value))) {
    specialtyStatus.textContent = "الاختصاص موجود ضمن هذه الفئة.";
    return;
  }
  specialtySubmit.disabled = true;
  specialtyStatus.textContent = "جارٍ حفظ الاختصاص…";
  try {
    const order = siblings.reduce((max, item) => Math.max(max, Number(item.order) || 0), 0) + 1;
    const added = await addSpecialtyAdmin({ categoryId, nameAr:nameAr.value, nameEn:nameEn.value, isActive:active.checked, order });
    specialties.push(added);
    specialtyForm.reset();
    specialtyCategory.value = categoryId;
    specialtySearch.value = "";
    renderSpecialties();
    specialtyStatus.textContent = "تمت إضافة الاختصاص.";
  } catch (error) {
    specialtyStatus.textContent = error.message || "تعذّر إضافة الاختصاص.";
  } finally {
    specialtySubmit.disabled = false;
  }
});
