import { getRegionById } from "./services/regions-service.js";
import { getActiveTownsByRegion } from "./services/towns-service.js";
import { normalizeSearch, showNotice } from "./ui.js";
import { getAllActiveProviders, townIdVariants } from "./services/providers-service.js?v=10.1.0";

const params = new URLSearchParams(location.search);
const regionId = params.get("region");
const categoryId = params.get("category");
const specialtyId = params.get("specialty");
const searchTerm = params.get("term");
const container = document.querySelector("#towns");
const input = document.querySelector("#town-search");
let towns = [];
let providerCounts = {};
const localizedName = item => window.AnaBadeI18n?.name(item) || item?.nameAr || item?.nameEn || "";

function render(filter = "") {
  const needle = normalizeSearch(filter);
  const visible = towns.filter(town => !needle || normalizeSearch(`${town.nameAr} ${town.nameEn || ""}`).includes(needle));
  container.innerHTML = "";
  container.className = "town-list";
  container.removeAttribute("aria-busy");
  if (!visible.length) {
    showNotice(container, filter ? "ما لقينا بلدة بهالاسم." : "ما في بلدات متاحة حالياً.", filter ? "جرّب كتابة جزء أقصر من الاسم." : "ستظهر البلدات بعد تفعيلها في Firestore.");
    return;
  }
  visible.forEach(town => {
    const link = document.createElement("a");
    link.className = "town-row";
    link.href = categoryId ? `providers.html?town=${encodeURIComponent(town.id)}&category=${encodeURIComponent(categoryId)}${specialtyId ? `&specialty=${encodeURIComponent(specialtyId)}` : ""}${searchTerm ? `&term=${encodeURIComponent(searchTerm)}` : ""}` : `categories.html?town=${encodeURIComponent(town.id)}`;
    link.innerHTML = `<span><strong></strong><small lang="en" dir="ltr"></small><b class="provider-count-badge"></b></span><span class="arrow" aria-hidden="true">←</span>`;
    link.querySelector("strong").textContent = localizedName(town);
    link.querySelector("small").textContent = window.AnaBadeI18n?.language() === "en" ? (town.nameAr || "") : (town.nameEn || "");
    link.querySelector(".provider-count-badge").textContent = `${(providerCounts[town.id] || 0).toLocaleString("en-US")} مسجّل`;
    container.append(link);
  });
}

if (!regionId) {
  showNotice(container, "لم يتم اختيار منطقة.", "ارجع إلى الصفحة الرئيسية واختر منطقتك.", true);
} else {
  try {
    const [region, items, providers] = await Promise.all([getRegionById(regionId), getActiveTownsByRegion(regionId), getAllActiveProviders()]);
    towns = items;
    const townLookup = new Map(towns.flatMap(town => townIdVariants(town).map(id => [id, town.id])));
    providerCounts = providers.reduce((result, provider) => {
      if (categoryId && provider.categoryId !== categoryId) return result;
      if (specialtyId && !(provider.specialtyIds || []).includes(specialtyId)) return result;
      const currentTownId = townLookup.get(provider.townId);
      if (currentTownId) result[currentTownId] = (result[currentTownId] || 0) + 1;
      return result;
    }, {});
    const regionName = localizedName(region) || "المنطقة";
    document.querySelector("#region-breadcrumb").textContent = regionName;
    document.querySelector("#towns-subtitle").textContent = `كل البلدات الفعّالة ضمن ${regionName}.`;
    document.querySelector("#town-count").textContent = `${towns.length.toLocaleString("en-US")} بلدة`;
    render();
  } catch (error) {
    console.error(error);
    showNotice(container, "ما قدرنا نحمّل البلدات.", "تحقّق من الإنترنت ومن Firestore Security Rules ثم حاول مجدداً.", true);
  }
}

document.querySelector("#town-search-form").addEventListener("submit", event => { event.preventDefault(); render(input.value); });
input.addEventListener("input", () => render(input.value));
