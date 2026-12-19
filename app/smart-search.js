import { normalizeSearch } from "/js/ui.js";
import { spokenServices } from "/js/spoken-services.js";
import { phrasesFor } from "/js/service-phrases.js?v=1";
import { isListingExpired } from "/js/listing-term.js";

const form = document.querySelector("#smart-search-form");
const serviceInput = document.querySelector("#service-search");
const locationInput = document.querySelector("#location-search");
const serviceList = document.querySelector("#service-suggestions");
const locationList = document.querySelector("#location-suggestions");
const status = document.querySelector("#smart-search-status");
const submitButton = document.querySelector("#smart-search-submit");
const mobileSearchQuery = window.matchMedia("(max-width: 42rem)");

const categoryAliases = {
  "food-restaurants":"مطعم مطاعم اكل أكل طعام وجبات توصيل restaurant restaurants food delivery",
  "health-medical":"دكتور طبيب اطباء أطباء مستشفى عيادة صحة صيدلية doctor clinic health medical pharmacy",
  "education-training":"استاذ أستاذ معلم مدرسة جامعة دروس تعليم تدريب teacher school education training",
  "cars-vehicles":"ميكانيكي سيارات سيارة دواليب كهرباء سيارات mechanic car cars vehicle garage",
  "construction-workshops":"بناء ورشة حداد نجار باطون construction workshop carpenter blacksmith",
  "home-maintenance":"كهربجي سباك دهان صيانة منزل تنظيف كهرباء plumber electrician maintenance cleaning",
  "photography-events":"مصور تصوير عرس حفلات مناسبات photographer photography wedding events",
  "professional-services":"محامي محاسب مهندس ترجمة خدمات مهنية lawyer accountant engineer professional",
  "technology-electronics":"كمبيوتر موبايل برمجة تكنولوجيا الكترونيات إلكترونيات computer mobile technology electronics",
  "beauty-care":"حلاق كوافير تجميل صالون عناية beauty barber salon care",
  "shops-retail":"محل سوق تجارة تسوق البسة ألبسة shop shops retail store shopping",
  "agriculture-animals":"زراعة مزارع حيوانات بيطري agriculture farm animals veterinary",
  "transport-delivery":"تاكسي نقل توصيل شحن taxi transport delivery shipping",
  "sports-entertainment":"رياضة نادي ترفيه العاب ألعاب gym sports entertainment games"
};

// User language is often a product or a need, while Firestore stores precise specialties.
// These aliases deliberately point to existing specialty document IDs (the leaves).
const specialtyAliases = {
  "lawyer":"محامي محاماة محاميين استشارة قانونية قانون دعاوى lawyer attorney legal",
  "notary":"كاتب عدل وكالة وكالات تصديق مستندات notary",
  "accountant":"محاسب محاسبة ضرائب حسابات accountant accounting tax",
  "real-estate-office":"عقارات عقار بيع بيت شراء بيت ايجار إيجار مكتب عقاري real estate property",
  "laptop-shop":"لابتوب لابتوبات نوتبوك كمبيوتر محمول شراء لابتوب بيع لابتوب laptop laptops notebook",
  "computer-repair":"تصليح لابتوب صيانة لابتوب تصليح كمبيوتر صيانة كمبيوتر فورمات laptop repair computer repair format",
  "mobile-shop":"تلفون تليفون هاتف جوال موبايل سمارت فون شراء تلفون بيع تلفون phone mobile smartphone",
  "mobile-repair":"تصليح تلفون صيانة تلفون شاشة تلفون بطارية تلفون تصليح موبايل صيانة موبايل phone repair mobile repair",
  "electronics-shop":"الكترونيات إلكترونيات اجهزة أجهزة كهربائية electronics devices",
  "internet-services":"انترنت إنترنت اشتراك نت واي فاي wifi internet",
  "software-development":"برمجة تطبيق برنامج سيستم software app application programming",
  "web-design":"موقع وبسايت ويب تصميم موقع website web design",
  "graphic-design":"غرافيك جرافيك لوغو شعار هوية بصرية graphic logo branding",
  "printing":"طباعة مطبعة كرت بزنس بروشور banner printing press",
  "security-cameras":"كاميرات مراقبة كاميرا مراقبة cctv security camera",
  "electrician":"كهربجي كهربائي كهرباء منزل اشتراك كهرباء electrician electrical",
  "building-electrician":"كهربجي بناء كهرباء بناء تمديد كهرباء building electrician wiring",
  "plumber":"سباك صحي تمديدات مياه plumber plumbing",
  "home-plumber":"سباك منازل سباك بيت مجاري مياه home plumber plumbing",
  "car-mechanic":"ميكانيكي ميكانيك تصليح سيارة كراج mechanic garage car repair",
  "auto-electrician":"كهربجي سيارات كهربائي سيارات كهرباء سيارة auto electrician",
  "tires":"دواليب اطارات إطارات بنشرجي tires wheels puncture",
  "restaurant":"مطعم مطاعم اكل أكل غدا غداء عشا عشاء restaurant food",
  "fast-food":"فاست فود وجبة سريعة برغر برغر ساندويش fast food burger sandwich",
  "cafe":"كافيه قهوة اركيلة أركيلة coffee cafe",
  "bakery":"فرن مخبز خبز bakery bread",
  "dentist":"طبيب اسنان طبيب أسنان دكتور اسنان دكتور أسنان سنان dentist dental",
  "general-doctor":"دكتور طبيب حكيم طب عام doctor physician general doctor",
  "pediatrician":"طبيب اطفال طبيب أطفال دكتور اطفال دكتور أطفال pediatrician children doctor",
  "ophthalmologist":"طبيب عيون دكتور عيون عيون ophthalmologist eye doctor",
  "dermatologist":"طبيب جلدية دكتور جلد جلدية dermatologist skin doctor",
  "cardiologist":"طبيب قلب دكتور قلب قلب cardiologist heart doctor",
  "gynecologist":"طبيب نسائية دكتور نسائية نسائية gynecologist women doctor",
  "pharmacy":"صيدلية دوا دواء ادوية أدوية pharmacy medicine",
  "medical-laboratory":"مختبر تحاليل فحص دم تحاليل laboratory blood test",
  "physiotherapy":"علاج فيزيائي علاج طبيعي فيزيو physiotherapy physical therapy",
  "barber":"حلاق حلاقة رجالي barber haircut",
  "women-salon":"كوافير صالون نسائي شعر نسائي women salon hairdresser",
  "photographer":"مصور فوتوغراف تصوير صور photographer photo",
  "videographer":"تصوير فيديو فيديو عرس videographer video",
  "taxi":"تاكسي سيارة اجرة سيارة أجرة taxi cab",
  "delivery":"دليفري توصيل طلب توصيل طلبات delivery courier",
  "private-tutor":"استاذ خصوصي أستاذ خصوصي مدرس خصوصي دروس خصوصية private tutor",
  "school":"مدرسة تسجيل مدرسة school",
  "veterinarian":"بيطري طبيب حيوانات دكتور حيوانات veterinarian vet"
};

let serviceItems = [];
let locationItems = [];
let selectedService = null;
let selectedLocation = null;
let regionById = new Map();
let categoryById = new Map();
let ready = false;
let pendingVoice = "";
let searchLoadFailed = false;

function language() {
  return localStorage.getItem("anaBadeLanguage") === "en" ? "en" : "ar";
}

function itemName(item) {
  if (item.name) return item.name;
  return language() === "en" ? (item.nameEn || item.nameAr) : (item.nameAr || item.nameEn);
}

function looseTokens(value) {
  return normalizeSearch(String(value || ""))
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map(token => token.startsWith("ال") && token.length > 3 ? token.slice(2) : token);
}

function searchable(value) {
  return looseTokens(value).join(" ");
}

function latinLocationKeys(value) {
  const name = normalizeSearch(value || "");
  if (!/^[a-z0-9\s-]+$/.test(name)) return [];
  const compact = name.replace(/[\s-]+/g, "");
  const withoutArticle = name.replace(/^al[\s-]+/, "").replace(/[\s-]+/g, "");
  return [compact, withoutArticle];
}

const phraseCache = new WeakMap();
const soundMatchScore = 125;
let lastServiceQuery;
function serviceQuery(query) {
  if (lastServiceQuery?.query !== query || !lastServiceQuery) {
    const key = serviceKey(query);
    lastServiceQuery = {query, key, sound:serviceSoundKey(key)};
  }
  return lastServiceQuery;
}
// Compare whole words, never the original display text or the provider's
// stored search term. Short words need more context to disambiguate them.
function serviceSoundKey(phrase) {
  return phrase.split(" ").map(word => {
    if (/^[a-z]{5,}$/.test(word)) return word.replace(/([a-z])\1/g, "$1");
    if (!/^[ء-ي]+$/.test(word) || word.length < 3) return word;
    return word.replace(/[صث]/g, "س").replace(/[ذظ]/g, "ز")
      .replace(/ض/g, "د").replace(/ط/g, "ت")
      .replace(/ا(?=يا$)/, "").replace(/[يه]$/, "ي");
  }).join(" ");
}

function similarService(a, b) {
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;
  // One missing long vowel in a long Arabic word, e.g. تلفون / تليفون.
  const left = a.split(" "), right = b.split(" ");
  if (left.length !== right.length) return false;
  let changes = 0;
  for (let i = 0; i < left.length; i++) {
    if (left[i] === right[i]) continue;
    if (++changes > 1) return false;
    const [longer, shorter] = left[i].length > right[i].length ? [left[i],right[i]] : [right[i],left[i]];
    if (longer.length < 6 || longer.length !== shorter.length + 1 || !/^[ء-ي]+$/.test(longer)) return false;
    let at = 0;
    while (longer[at] === shorter[at]) at++;
    if (!at || at === shorter.length || !/[اوي]/.test(longer[at]) || longer.slice(at+1) !== shorter.slice(at)) return false;
  }
  return true;
}

function serviceKeys(item) {
  if (!phraseCache.has(item)) {
    const labels = item.type === "specialty" ? [item.nameAr, item.nameEn, ...phrasesFor(item.id)] : [item.searchTerm];
    const keys = labels.filter(Boolean).map(serviceKey);
    const actions = item.type === "specialty" ? (spokenServices[item.id] || "").split("|").filter(Boolean).map(serviceKey) : [];
    phraseCache.set(item, {keys, actions, sounds:[...new Set([...keys, ...actions].map(serviceSoundKey))]});
  }
  return phraseCache.get(item);
}

function matchScore(item, query) {
  const leaf = item.type === "specialty" || item.type === "provided-item";
  const prepared = leaf ? serviceQuery(query) : null;
  const needle = leaf ? prepared.key : searchable(query);
  if (!needle) return item.defaultRank ?? 10;
  if (leaf) {
    const {keys, actions, sounds} = serviceKeys(item);
    if (keys.includes(needle)) return item.type === "specialty" ? 155 : 150;
    if (actions.includes(needle)) return 145;
    if (sounds.some(key => similarService(prepared.sound, key))) return soundMatchScore;
    if (keys.some(key => key.startsWith(needle))) return 105;
  }
  if (item.type === "town" || item.type === "region") {
    const typedName = normalizeSearch(query);
    const names = [item.nameAr, item.nameEn].filter(Boolean).map(normalizeSearch);
    if (names.includes(typedName)) return 150;
    const queryKey = latinLocationKeys(query)[0];
    if (queryKey && latinLocationKeys(item.nameEn).includes(queryKey)) return 145;
    if (names.some(name => name.startsWith(typedName))) return 130;
  }
  const haystack = item.searchText;
  if (haystack === needle) return 120;
  if (haystack.startsWith(needle)) return 100;
  if (item.type === "provided-item" && needle.includes(haystack)) return 92;
  if (haystack.includes(needle)) return 82;
  const tokens = needle.split(" ");
  if (tokens.every(token => haystack.includes(token))) return 65;
  if (item.type === "provided-item" && tokens.length > 1 &&
      tokens.every(token => haystack.includes(token) || item.specialtyText.includes(token))) return 65;
  if (tokens.some(token => haystack.includes(token))) return 35;
  return 0;
}

function ranked(items, query, limit = 8) {
  return items
    .map(item => ({ item, score:matchScore(item, query) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || (a.item.typeRank ?? 9) - (b.item.typeRank ?? 9) || itemName(a.item).localeCompare(itemName(b.item), language()))
    .filter((entry, index) => index < limit || entry.score >= 130)
    .map(entry => entry.item);
}

function serviceTypeLabel(type) {
  const ar = { category:"فئة عامة", specialty:"اختصاص دقيق", "provided-item":"منتج أو خدمة" };
  const en = { category:"General category", specialty:"Precise specialty", "provided-item":"Product or service" };
  return (language() === "en" ? en : ar)[type];
}

function locationTypeLabel(type) {
  const ar = { town:"بلدة", region:"منطقة" };
  const en = { town:"Town", region:"Region" };
  return (language() === "en" ? en : ar)[type];
}

function syncMobileSearchViewport() {
  if (!mobileSearchQuery.matches) return;
  const viewport = window.visualViewport;
  const visibleHeight = viewport?.height || window.innerHeight;
  const keyboardOffset = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
  document.documentElement.style.setProperty("--search-visible-height", `${visibleHeight}px`);
  document.documentElement.style.setProperty("--search-keyboard-offset", `${keyboardOffset}px`);
}

function updateMobileSearchState() {
  const hasOpenSheet = mobileSearchQuery.matches && (!serviceList.hidden || !locationList.hidden);
  document.body.classList.toggle("search-sheet-open", hasOpenSheet);
  form.classList.toggle("has-mobile-sheet", hasOpenSheet);
  if (hasOpenSheet) syncMobileSearchViewport();
}

function setExpanded(input, list, expanded) {
  if (expanded && mobileSearchQuery.matches) {
    const otherList = list === serviceList ? locationList : serviceList;
    const otherInput = list === serviceList ? locationInput : serviceInput;
    otherList.hidden = true;
    otherInput.closest(".smart-combobox").classList.remove("is-expanded");
    otherInput.setAttribute("aria-expanded", "false");
    otherInput.removeAttribute("aria-activedescendant");
  }
  input.setAttribute("aria-expanded", String(expanded));
  list.hidden = !expanded;
  input.closest(".smart-combobox").classList.toggle("is-expanded", expanded);
  if (!expanded) input.removeAttribute("aria-activedescendant");
  updateMobileSearchState();
}

function mobileSuggestionsHeader(input, list, kind) {
  const header = document.createElement("div");
  header.className = "mobile-suggestions-head";
  const title = document.createElement("b");
  title.textContent = kind === "service"
    ? (language() === "en" ? "What do you need?" : "شو بدّك؟")
    : (language() === "en" ? "Where do you need it?" : "وين بدّك؟");
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", language() === "en" ? "Close suggestions" : "إغلاق الاقتراحات");
  close.textContent = "×";
  close.addEventListener("pointerdown", event => event.preventDefault());
  close.addEventListener("click", () => {
    setExpanded(input, list, false);
    input.blur();
  });
  header.append(title, close);
  return header;
}

function renderSuggestions(input, list, items, kind) {
  list.replaceChildren();
  list._items = items;
  list._activeIndex = -1;
  input.removeAttribute("aria-activedescendant");
  if (!items.length) {
    const empty = document.createElement("li");
    empty.className = "smart-suggestion-empty";
    empty.setAttribute("role", "status");
    empty.textContent = searchLoadFailed
      ? (language() === "en" ? "Could not load suggestions. Refresh to try again." : "ما قدرنا نحمّل الاقتراحات. حدّث الصفحة وجرّب من جديد.")
      : !ready
        ? (language() === "en" ? "Loading suggestions…" : "عم نحمّل الاقتراحات…")
        : (language() === "en" ? "No matching suggestions" : "ما لقينا اقتراح مطابق");
    list.append(empty);
    setExpanded(input, list, true);
    return;
  }
  items.forEach((item, index) => {
    const option = document.createElement("li");
    option.id = `${list.id}-option-${index}`;
    option.className = "smart-suggestion";
    option.setAttribute("role", "option");
    option.dataset.index = String(index);
    const icon = document.createElement("span");
    icon.className = "suggestion-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = kind === "service" ? ({ category:"⌘", specialty:"•", "provided-item":"◇" }[item.type]) : (item.type === "town" ? "⌖" : "◉");
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    const meta = document.createElement("small");
    title.textContent = locationLabel(item);
    meta.textContent = kind === "service" ? `${serviceTypeLabel(item.type)}${item.meta ? ` · ${item.meta}` : ""}` : `${locationTypeLabel(item.type)}${item.meta ? ` · ${item.meta}` : ""}`;
    copy.append(title, meta);
    option.append(icon, copy);
    option.addEventListener("pointerdown", event => event.preventDefault());
    option.addEventListener("click", () => choose(input, list, item, kind));
    list.append(option);
  });
  setExpanded(input, list, true);
}

function choose(input, list, item, kind) {
  input.value = locationLabel(item);
  if (kind === "service") selectedService = item; else selectedLocation = item;
  input.classList.add("has-selection");
  setExpanded(input, list, false);
  status.textContent = language() === "en" ? "Ready to search." : "جاهز للبحث.";
  (kind === "service" ? locationInput : submitButton).focus();
}

function suggestionsFor(kind, query) {
  if (kind === "location") {
    const options = townMatches(query);
    if (options) return [...options];
  }
  if (kind === "service" && providers.some(item => isListingExpired(item))) {
    providers = providers.filter(item => !isListingExpired(item));
    serviceItems = [...providedItemSearchItems(providers, new Map(directory.specialties.map(item => [item.id, item]))),
      ...serviceItems.filter(item => item.type !== "provided-item")];
  }
  let items = kind === "service" ? serviceItems : locationItems;
  if (kind === "service" && searchable(query)) {
    const hasStrongLeaf = items.some(item => (item.type === "specialty" || item.type === "provided-item") && matchScore(item, query) >= 65);
    if (hasStrongLeaf) {
      const multiWord = searchable(query).includes(" ");
      items = items.filter(item => item.type !== "category" && (!multiWord || matchScore(item, query) >= 65));
    }
  }
  return ranked(items, query);
}

function refresh(input, list, kind) {
  renderSuggestions(input, list, ready ? suggestionsFor(kind, input.value) : [], kind);
}

function moveActive(input, list, direction) {
  const options = [...list.querySelectorAll('[role="option"]')];
  if (!options.length) return;
  list._activeIndex = ((list._activeIndex ?? -1) + direction + options.length) % options.length;
  options.forEach((option, index) => option.setAttribute("aria-selected", String(index === list._activeIndex)));
  const active = options[list._activeIndex];
  input.setAttribute("aria-activedescendant", active.id);
  active.scrollIntoView({ block:"nearest" });
}

function bindCombobox(input, list, kind) {
  const panel = document.createElement("div");
  panel.className = "mobile-search-panel";
  input.before(panel);
  panel.append(mobileSuggestionsHeader(input, list, kind), input, list);
  input.addEventListener("focus", () => refresh(input, list, kind));
  input.addEventListener("input", () => {
    pendingVoice = "";
    input.classList.remove("has-selection");
    if (kind === "service") selectedService = null; else selectedLocation = null;
    refresh(input, list, kind);
  });
  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (list.hidden) refresh(input, list, kind);
      moveActive(input, list, event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && !list.hidden && list._activeIndex >= 0) {
      event.preventDefault();
      choose(input, list, list._items[list._activeIndex], kind);
    } else if (event.key === "Escape") {
      setExpanded(input, list, false);
    }
  });
  panel.addEventListener("focusout", () => window.setTimeout(() => {
    if (!panel.contains(document.activeElement)) setExpanded(input, list, false);
  }, 120));
}

mobileSearchQuery.addEventListener("change", () => {
  if (!mobileSearchQuery.matches) {
    document.body.classList.remove("search-sheet-open");
    form.classList.remove("has-mobile-sheet");
  }
  updateMobileSearchState();
});
window.visualViewport?.addEventListener("resize", syncMobileSearchViewport);
window.visualViewport?.addEventListener("scroll", syncMobileSearchViewport);

function resolveTyped(kind) {
  const input = kind === "service" ? serviceInput : locationInput;
  const current = kind === "service" ? selectedService : selectedLocation;
  if (current) return current;
  if (kind === "location") {
    const options = townMatches(input.value);
    if (options) return options.size === 1 ? [...options][0] : null;
  }
  const matches = suggestionsFor(kind, input.value);
  if (!matches.length) return null;
  const firstScore = matchScore(matches[0], input.value);
  const secondScore = matches[1] ? matchScore(matches[1], input.value) : 0;
  if (kind === "service" && firstScore === soundMatchScore && secondScore === firstScore) return null;
  if (kind === "service" && firstScore === secondScore && matches[0].type === "specialty" && matches[1]?.type === "specialty") return null;
  if (kind === "service" && firstScore === secondScore && matches[0].type === "provided-item" && matches[1]?.type === "provided-item" && matches[0].specialtyId !== matches[1].specialtyId) return null;
  return firstScore >= 65 ? matches[0] : null;
}

function destination(service, location) {
  const resolvedSpecialtyId = service.type === "provided-item" ? service.specialtyId : (service.type === "specialty" ? service.id : "");
  const specialtyPart = resolvedSpecialtyId ? `&specialty=${encodeURIComponent(resolvedSpecialtyId)}` : "";
  const termPart = service.type === "provided-item" ? `&term=${encodeURIComponent(service.searchTerm)}` : "";
  if (location.type === "region") return `providers.html?region=${encodeURIComponent(location.id)}&category=${encodeURIComponent(service.categoryId)}${specialtyPart}${termPart}`;
  return `providers.html?town=${encodeURIComponent(location.id)}&category=${encodeURIComponent(service.categoryId)}${specialtyPart}${termPart}`;
}

function providedItemSearchItems(providers, specialtyById) {
  const grouped = new Map();
  providers.forEach(provider => {
    if (isListingExpired(provider)) return;
    if (!Array.isArray(provider.providedItems) || !Array.isArray(provider.specialtyIds)) return;
    provider.providedItems.forEach(value => {
      const label = String(value || "").trim().replace(/\s+/g, " ");
      const normalized = searchable(label);
      if (!normalized || label.length > 40) return;
      provider.specialtyIds.forEach(specialtyId => {
        const specialty = specialtyById.get(specialtyId);
        if (!specialty) return;
        const key = `${normalized}::${specialtyId}`;
        const current = grouped.get(key) || { label, normalized, specialty, categoryId:provider.categoryId || specialty.categoryId, count:0 };
        current.count += 1;
        grouped.set(key, current);
      });
    });
  });
  return [...grouped.values()].map(item => ({
    id:`provided-${item.specialty.id}-${item.normalized}`,
    name:item.label,
    type:"provided-item",
    typeRank:-1,
    defaultRank:0,
    categoryId:item.categoryId,
    specialtyId:item.specialty.id,
    searchTerm:item.label,
    providerCount:item.count,
    meta:`${itemName(item.specialty)} · ${item.count} ${language() === "en" ? (item.count === 1 ? "provider" : "providers") : (item.count === 1 ? "مقدّم" : "مقدّمين")}`,
    searchText:item.normalized,
    specialtyText:searchable(`${item.specialty.nameAr} ${item.specialty.nameEn || ""}`)
  }));
}

const cacheKey = "anaBadde.directory.v1";
let directory;
let providers = [];
const offeringsKey = "anaBadde.offerings.v1";
let liveOfferingsLoaded = false;

async function loadLocalOfferings() {
  let items;
  try {
    items = JSON.parse(localStorage.getItem(offeringsKey));
  } catch (error) {
    console.warn("Offering cache unavailable", error);
  }
  if (!Array.isArray(items)) {
    const response = await fetch("/js/search-offerings.json?v=1");
    if (!response.ok) throw new Error("Offerings unavailable");
    items = await response.json();
  }
  if (liveOfferingsLoaded) return;
  providers = items.filter(item => !isListingExpired(item));
  if (directory) applyDirectory(directory);
}

function refreshOpenLists() {
  if (!serviceList.hidden || document.activeElement === serviceInput) refresh(serviceInput, serviceList, "service");
  if (!locationList.hidden || document.activeElement === locationInput) refresh(locationInput, locationList, "location");
}

function applyDirectory(data) {
  const { regions, towns, categories, specialties } = data;
  if (![regions, towns, categories, specialties].every(Array.isArray)) throw new Error("Invalid directory");
  regionById = new Map(regions.map(item => [item.id, item]));
  categoryById = new Map(categories.map(item => [item.id, item]));
  const specialtyById = new Map(specialties.map(item => [item.id, item]));
  serviceItems = [
    ...providedItemSearchItems(providers, specialtyById),
    ...categories.map((item, index) => ({ ...item, type:"category", typeRank:1, defaultRank:40 - index, categoryId:item.id, raw:item, searchText:searchable(`${item.nameAr} ${item.nameEn || ""} ${categoryAliases[item.id] || ""}`) })),
    ...specialties.map(item => ({ ...item, type:"specialty", typeRank:0, defaultRank:25, raw:item, meta:itemName(categoryById.get(item.categoryId) || {}), searchText:searchable(`${item.nameAr} ${item.nameEn || ""} ${specialtyAliases[item.id] || ""}`) }))
  ];
  locationItems = [
    ...towns.filter(item => regionById.has(item.regionId)).map(item => ({ ...item, type:"town", typeRank:0, defaultRank:30, raw:item, meta:itemName(regionById.get(item.regionId)), searchText:searchable(`${item.nameAr} ${item.nameEn || ""} ${item.legacyKey || ""}`) })),
    ...regions.map(item => ({ ...item, type:"region", typeRank:1, defaultRank:15, raw:item, searchText:searchable(`${item.nameAr} ${item.nameEn || ""}`) }))
  ];
  directory = data;
  if (!ready) {
    ready = true;
    submitButton.disabled = false;
    status.textContent = language() === "en" ? "Start typing and choose from the suggestions." : "بلّش كتابة واختار من الاقتراحات.";
  }
  if (selectedService) selectedService = serviceItems.find(item => item.type === selectedService.type && item.id === selectedService.id) || null;
  if (selectedLocation) selectedLocation = locationItems.find(item => item.type === selectedLocation.type && item.id === selectedLocation.id) || null;
  refreshOpenLists();
  if (pendingVoice) runVoiceSearch(pendingVoice);
}

async function loadLocalDirectory() {
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return applyDirectory(JSON.parse(cached));
  } catch (error) {
    console.warn("Search cache unavailable", error);
  }
  const response = await fetch("/js/search-directory.json?v=1");
  if (!response.ok) throw new Error("Directory unavailable");
  const data = await response.json();
  if (!ready) applyDirectory(data);
}

function cacheIndex(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.warn("Search cache write failed", error);
  }
}

function updateOfferings(rows) {
  liveOfferingsLoaded = true;
  providers = rows.filter(item => !isListingExpired(item));
  cacheIndex(offeringsKey, providers);
  if (directory) applyDirectory(directory);
}

async function watchIndex() {
  const [{ db }, { doc, onSnapshot }] = await Promise.all([
    import("/js/firebase.js"),
    import("https://www.gstatic.com/firebasejs/12.18.0/firebase-firestore.js")
  ]);
  const data = {};
  const keys = ["regions", "towns", "categories", "specialties"];
  const firstLoads = [...keys, "providers"].map(key => new Promise((resolve, reject) => {
    onSnapshot(doc(db, "searchIndex", key), { includeMetadataChanges:true }, snapshot => {
      if (snapshot.metadata.fromCache) return;
      const rows = snapshot.data()?.rows;
      if (!Array.isArray(rows)) {
        reject(new Error("Missing search index: " + key));
        return;
      }
      if (key === "providers") {
        updateOfferings(rows);
      } else {
        data[key] = rows;
        if (keys.every(name => data[name])) {
          applyDirectory(data);
          cacheIndex(cacheKey, data);
        }
      }
      resolve();
    }, reject);
  }));
  await Promise.all(firstLoads);
}

async function loadSearchData() {
  const local = loadLocalDirectory();
  loadLocalOfferings().catch(error => console.warn("Local offerings unavailable", error));
  const live = watchIndex().catch(error => console.warn("Search index unavailable", error));
  await Promise.allSettled([local, live]);
  if (!ready) {
    searchLoadFailed = true;
    status.textContent = language() === "en" ? "Search is temporarily unavailable. Browse the categories below." : "تعذّر تجهيز البحث حالياً. فيك تتصفّح الفئات تحت.";
    status.classList.add("is-error");
    refreshOpenLists();
  }
}

function voicePlaceKey(value) {
  return searchable(String(value || "").normalize("NFC").replace(/[ـ\u200e\u200f]/g, "").replace(/ٱ/g,"ا")).replace(/\s/g, "");
}

const townBase = item => item.nameAr?.split(/[a-z(]/i)[0].trim() || "";
const districtOverrides = {
  "mount-lebanon__mansourieh-aalay":"عاليه",
  "mount-lebanon__mansourieh-almtn":"المتن",
  "north-lebanon__kefraya-al-koura":"الكورة"
};
const district = item => districtOverrides[item.id] || item.nameAr?.match(/\(([^)]+)\)/)?.[1]?.trim() || "";
function locationLabel(item) {
  if (item.type !== "town" || language() === "en") return itemName(item);
  const base = townBase(item);
  if (!base || !voicePlaces().shared.has(voicePlaceKey(base))) return itemName(item);
  return [base, district(item) || item.meta].filter(Boolean).join(" · ");
}
const townVariants = { "كفريا": ["كفريه","kefraya","kafraiya","kafraya","kufraya"] };

// Restrict sound changes to town names. Never rewrite the service or the
// displayed spelling. Preserve short names and all exact directory matches.
function townSoundKey(key) {
  if (key.length < 4 || !/^[ء-ي]+$/.test(key)) return "";
  return key.replace(/ا(?=يا$)/, "").replace(/[يه]$/, "ي");
}

function townMatches(value) {
  const key = voicePlaceKey(value);
  const {exact, shared, sounds} = voicePlaces();
  if (shared.has(key)) return shared.get(key);
  if (exact.has(key)) return null;
  const simple = sounds.get(townSoundKey(key));
  if (simple) return simple;
  // Apply the same rule before a district or region, e.g. كفرايا بالبقاع.
  const words = value.trim().split(/\s+/);
  for (let i = words.length - 1; i > 0; i--) {
    const prefix = voicePlaceKey(words.slice(0, i).join(" "));
    const group = exact.get(prefix) || sounds.get(townSoundKey(prefix));
    if (!group) continue;
    const area = words.slice(i).join(" ");
    const areaKey = voicePlaceKey(area);
    const matches = new Set();
    for (const item of group) {
      if (item.type !== "town") continue;
      if (qualifiers(item).some(name => ["", "ب", "في ", "in ", "بقضاء ", "قضاء "]
        .some(link => voicePlaceKey(link + name) === areaKey))) matches.add(item);
    }
    if (matches.size) return matches;
  }
  return null;
}
function qualifiers(item) {
  const region = regionById.get(item.regionId);
  return [district(item),region?.nameAr,region?.nameEn,
    ...(spokenPlaces[item.regionId] || []),
    ...(item.regionId === "north-lebanon" ? ["الشمال"] : item.regionId === "south-lebanon" ? ["الجنوب"] : []),
    ...(district(item) === "الكورة" ? ["koura"] : district(item) === "زغرتا" ? ["zgharta"] : district(item) === "صيدا" ? ["saida"] : [])
  ].filter(Boolean);
}

const spokenPlaces = {
  "albekaa__al-marj": ["marj", "marje", "marj bekaa", "marge"],
  "albekaa__majdal-aanjar": ["مجد عنجر", "majdal anjar", "majdel aanjar", "majdal anjer", "majdal عنجر", "مجدل anjar"],
  "albekaa__barelyas": ["bar elias", "bar elyas", "bar ilyas", "barr elias"],
  "albekaa__chtoura": ["shtoura", "shtura", "chtura"],
  "albekaa__zahle": ["zahleh", "zahla", "zahlé"],
  "mount-lebanon__aalay": ["aley", "alay", "aaley"],
  "north-lebanon__tripoli": ["trablos", "trablus", "tarablus"],
  "south-lebanon__saida": ["sayda", "sidon"],
  "south-lebanon__sour-tyre": ["sour", "sur", "tyre"],
  "kesrouane__jbeil": ["jbayl", "byblos", "jbeil"],
  beirut: ["bayrut", "beyrouth", "bayrout", "beyrut"],
  albekaa: ["bekaa", "beqaa", "bikaa", "bekah"]
};

function spokenLatin(value) {
  return value.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()
    .replace(/\b(?:al|el)[ -]+/g, "").replace(/[^a-z]/g, "")
    .replace(/aa/g, "a").replace(/ou/g, "u").replace(/eh$/, "e");
}

let voiceIndex;
function voicePlaces() {
  if (voiceIndex?.source === locationItems) return voiceIndex;
  const exact = new Map(), latin = new Map();
  function add(map, key, item) {
    if (!key) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(item);
  }
  for (const item of locationItems) {
    const names = [item.nameAr, item.nameEn, item.legacyKey, item.nameAr?.split(/[a-z(]/i)[0], ...(spokenPlaces[item.id] || [])];
    if (item.nameAr?.includes("(")) names.push(item.nameAr.split(/[a-z]/i)[0].replace(/[()‎]/g, " "));
    for (const name of names.filter(Boolean)) {
      add(exact, voicePlaceKey(name), item);
      if (/^[a-z -]+$/i.test(name)) add(latin, spokenLatin(name), item);
    }
  }
  const shared = new Map(), sounds = new Map();
  for (const item of locationItems) {
    if (item.type !== "town") continue;
    const base = townBase(item);
    add(sounds, townSoundKey(voicePlaceKey(base)), item);
    // A short first word may be dictated with a long vowel (جب → جيب).
    // Require the rest of the compound name, and keep collisions for askTown.
    const short = base.match(/^([ء-ي])([ء-ي])\s+(.+)$/);
    if (short) {
      for (const vowel of ["ي","و"]) {
        const spoken = short[1] + vowel + short[2] + " " + short[3];
        add(sounds, townSoundKey(voicePlaceKey(spoken)), item);
      }
    }
    const group = exact.get(voicePlaceKey(base));
    if (!base || !group || group.size < 2) continue;
    for (const name of [base, ...(townVariants[base] || [])]) {
      add(shared, voicePlaceKey(name), item);
      for (const area of qualifiers(item)) {
        for (const link of [" ", " ب", " في ", " in ", " بقضاء ", " قضاء "]) {
          add(shared, voicePlaceKey(name + link + area), item);
        }
      }
    }
  }
  return voiceIndex = {source:locationItems, exact, latin, shared, sounds};
}

// Only strip conversational words at phrase boundaries.
function cleanRequest(text) {
  return text.trim()
    .replace(/^(?:(?:لو سمحت|اذا بتريد|انا بدي لاقي|انا بدي|بدي لاقي|بدي|وين فيني لاقي|وين بلاقي|وين في|وين|في|حدا|شخص|واحد|وحده|يلي|عم فتش علي|عم دور علي|عم بفتش علي|عم بدور علي|فتشلي علي|دورلي علي|عبالي|i need|i want|find me|find|looking for|a|an) +)+/,"")
    .replace(/ (?:لو سمحت|اذا بتريد|please)$/,"").trim();
}

function splitVoiceQuery(text) {
  const normalized = normalizeSearch(text.normalize("NFC").replace(/[ـ\u200e\u200f]/g,"").replace(/ٱ/g,"ا").replace(/[À-ž]/g, c => c.normalize("NFD")[0])).replace(/[^a-z0-9\u0621-\u064a ]+/g, " ")
    .trim().replace(/\s+/g, " ");
  const {exact, latin, shared} = voicePlaces();
  function lookup(variant) {
    const key = voicePlaceKey(variant);
    const matches = shared.get(key) || exact.get(key) || (/^[a-z ]+$/.test(variant) && latin.get(spokenLatin(variant)));
    if (matches && variant.startsWith("ب")) {
      const shorter = shared.get(voicePlaceKey(variant.slice(1)));
      if (shorter?.size > 1) return new Set([...matches, ...shorter]);
    }
    return matches;
  }
  function matchPlace(phrase) {
    const variants = [...new Set([phrase, phrase.replace(/^(?:في |in |ب\s*)/, "")])];
    for (const find of [lookup, townMatches]) {
      for (const place of variants) {
        const matches = find(place);
        if (matches) return {place, matches, location:matches.size === 1 ? [...matches][0] : null};
      }
    }
    return null;
  }
  const words = cleanRequest(normalized).split(" ");
  // Match compound place names before shorter ones, including a leading ب.
  for (let end = Math.min(7, words.length - 1); end > 0; end--) {
    const start = words.slice(0, end).join(" ");
    const rest = words.slice(end).join(" ");
    const service = cleanRequest(rest);
    // بيصور can mean "takes photos" or "in Baysour". Require a request
    // marker or a recognized service after an unmarked location.
    if (service === rest && !/^(بال|ب |in )/.test(start) && !actionSounds.has(serviceQuery(rest).sound)) continue;
    const match = matchPlace(start);
    if (match && service) return {service, ...match};
  }
  for (let i = Math.max(0, words.length - 7); i < words.length; i++) {
    const suffix = words.slice(i).join(" ");
    const match = matchPlace(suffix);
    if (!match) continue;
    const service = words.slice(0, i).join(" ").replace(/(?:^| )(في|ب|in)$/, "");
    return {service:cleanRequest(service), ...match};
  }
  const [service, place = ""] = words.join(" ").split(/ (?:في|ب|in) /);
  // Keep a recognized service even when an attached ب precedes an unknown town.
  if (!place && words.length > 1 && !voiceService(service)) {
    for (let i = words.length - 1; i > 0; i--) {
      if (!/^ب[ء-ي]/.test(words[i])) continue;
      const prefix = words.slice(0,i).join(" ");
      if (voiceService(prefix)) return {service:prefix, place:words.slice(i).join(" ").slice(1), location:null};
    }
  }
  return { service, place, location:null };

}

function serviceKey(value) {
  return searchable(String(value || "").normalize("NFC").replace(/[ـ\u064b-\u065f]/g, "").replace(/ٱ/g, "ا"))
    .split(" ").map(word => {
      if (/^ان[جك]ليزي[هة]?$/.test(word)) return "انكليزي";
      if (word === "استاد") return "استاذ";
      return word.replace(/ؤ/g, "و").replace(/ئ/g, "ي");
    }).join(" ");
}

const actionSounds = new Set(Object.values(spokenServices)
  .flatMap(phrases => phrases.split("|")).map(phrase => serviceSoundKey(serviceKey(phrase))));

function voiceService(query) {
  const phrase = serviceKey(query);
  if (!phrase) return null;
  const action = phrase.replace(/^(بي[صس]لح|بيركب|بيعمل|بيدرس|بيعلم|بيبيع)لي /, "$1 ");
  if (["بيدرس","بيعلم","بيصلح","بيركب","بيبيع","بيعمل"].includes(action)) return null;
  if (["دكتور","طبيب","حكيم","استاذ","مدرس","معلم","دكتوره","طبيبه","استاذه"].includes(phrase)) return null;
  const lookup = action === phrase ? query : action;
  const matches = suggestionsFor("service", lookup).filter(item => item.type !== "category" && matchScore(item, lookup) >= 65);
  if (!matches.length && ["همبرغر", "همبرجر", "hamburger"].includes(phrase)) {
    const restaurant = serviceItems.find(item => item.type === "specialty" && item.id === "restaurant");
    if (restaurant) return { ...restaurant, type:"provided-item", specialtyId:restaurant.id, name:query, searchTerm:query };
  }
  if (!matches.length) return null;
  if (matches.length > 1 && matchScore(matches[0], lookup) === matchScore(matches[1], lookup)) return null;
  return matches[0];
}

let awaitingTowns = [];

function askTown(options, respond) {
  awaitingTowns = options;
  const en = language() === "en";
  const base = townBase(options[0]);
  const mixed = options.some(item => townBase(item) !== base);
  const question = mixed ? (en ? "Which town do you mean?" : "أيّ بلدة قصدك؟")
    : en ? `Which ${options[0].nameEn || base} do you mean?` : `أيّ ${base} قصدك؟`;
  respond("location", selectedService ? itemName(selectedService) : base);
  const dialog = document.querySelector("#voice-result[open]");
  const host = dialog ? dialog.querySelector("#voice-hint") : document.querySelector("#state") || status;
  if (dialog) dialog.querySelector("#voice-status").textContent = question;
  host.textContent = dialog ? (en ? "Choose or say the area" : "اختار من اللائحة أو احكي اسم المنطقة") : question;
  const list = document.createElement("div");
  list.className = "town-choices";
  list.setAttribute("role","group");
  list.setAttribute("aria-label", question);
  for (const option of options) {
    const button = document.createElement("button");
    button.type = "button";
    const area = district(option);
    const region = itemName(regionById.get(option.regionId) || {});
    button.textContent = [mixed && townBase(option), region, area].filter(Boolean).join(" · ");
    button.onclick = () => {
      if (awaitingTowns !== options) return;
      awaitingTowns = [];
      host.replaceChildren();
      selectedLocation = option;
      finishVoiceSearch({service:serviceInput.value,place:option.nameAr}, respond);
    };
    list.append(button);
  }
  host.append(list);
  list.firstElementChild.focus();
}

function runVoiceSearch(request) {
  pendingVoice = ready ? "" : request;
  if (!ready) return;
  const {text, missing, respond} = request;
  let parsed = splitVoiceQuery(text);
  if (missing === "location" && awaitingTowns.length) {
    const answer = voicePlaceKey(normalizeSearch(text).replace(/^(?:(?:قصدي|بمنطقه|في|قضاء|بقضاء|منطقه) +)+/, ""));
    const matches = awaitingTowns.filter(item => qualifiers(item).some(area =>
      [area,"ب"+area].some(value => voicePlaceKey(value) === answer)));
    if (matches.length) {
      parsed = {service:"",place:text,matches:new Set(matches),location:matches.length === 1 ? matches[0] : null};
    } else if (!parsed.location && !parsed.matches) {
      return askTown(awaitingTowns, respond);
    }
  }
  awaitingTowns = [];
  if (missing !== "location" || (parsed.location && parsed.service)) selectedService = voiceService(parsed.service);
  if (missing !== "service" || parsed.location) selectedLocation = parsed.location;
  if (parsed.matches?.size > 1 && [...parsed.matches].every(item => item.type === "town")) {
    selectedLocation = null;
    locationInput.value = parsed.place;
    locationInput.classList.remove("has-selection");
    serviceInput.value = selectedService ? itemName(selectedService) : parsed.service;
    return askTown([...parsed.matches], respond);
  }
  finishVoiceSearch(parsed, respond, text);
}

function finishVoiceSearch(parsed, respond, transcript = "") {
  serviceInput.value = selectedService ? itemName(selectedService) : parsed.service;
  locationInput.value = selectedLocation ? locationLabel(selectedLocation) : parsed.place;
  serviceInput.classList.toggle("has-selection", Boolean(selectedService));
  locationInput.classList.toggle("has-selection", Boolean(selectedLocation));
  if (selectedService && selectedLocation) {
    respond("", serviceInput.value + " · " + locationInput.value, () => form.requestSubmit());
    return;
  }
  const en = language() === "en";
  status.textContent = !selectedService
    ? (en ? "Choose the service." : "حدّد الخدمة المطلوبة.")
    : (en ? "Choose the town or region." : "حدّد البلدة أو المنطقة.");
  respond(selectedService ? "location" : selectedLocation ? "service" : "",
    selectedService ? serviceInput.value : selectedLocation ? locationInput.value : transcript);
}

document.addEventListener("voice-cancel", () => { pendingVoice = ""; awaitingTowns = []; });
document.addEventListener("voice-query", event => runVoiceSearch(event.detail));
bindCombobox(serviceInput, serviceList, "service");
bindCombobox(locationInput, locationList, "location");
submitButton.disabled = true;

form.addEventListener("submit", event => {
  event.preventDefault();
  if (!ready) return;
  const service = resolveTyped("service");
  const location = resolveTyped("location");
  if (!service) {
    status.textContent = language() === "en" ? "Choose a service or specialty from the suggestions." : "اختار خدمة أو اختصاص من الاقتراحات.";
    serviceInput.focus(); refresh(serviceInput, serviceList, "service"); return;
  }
  if (!location) {
    status.textContent = language() === "en" ? "Choose a town or region from the suggestions." : "اختار بلدة أو منطقة من الاقتراحات.";
    locationInput.focus(); refresh(locationInput, locationList, "location"); return;
  }
  const url = destination(service, location);
  if (!url) {
    status.textContent = language() === "en" ? "This provider is not listed in the selected location." : "هيدا البزنس مش مسجّل بالمكان اللي اخترته.";
    return;
  }
  status.textContent = language() === "en" ? "Opening results…" : "عم نفتح النتائج…";
  window.location.assign(url);
});

document.querySelectorAll(".search-examples button").forEach(button => button.addEventListener("click", () => {
  serviceInput.value = button.dataset.service;
  locationInput.value = button.dataset.location;
  selectedService = ranked(serviceItems, serviceInput.value, 1)[0] || null;
  selectedLocation = ranked(locationItems, locationInput.value, 1)[0] || null;
  serviceInput.classList.toggle("has-selection", Boolean(selectedService));
  locationInput.classList.toggle("has-selection", Boolean(selectedLocation));
  form.requestSubmit();
}));

loadSearchData();
