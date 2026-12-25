import { trackCard } from "./business-activity.js?v=1";
import { getActiveTownsByRegion, getAllActiveTowns, getTownById } from "./services/towns-service.js";
import { getRegionById } from "./services/regions-service.js";
import { getCategoryById } from "./services/categories-service.js";
import { getSpecialtyById } from "./services/specialties-service.js";
import { getVisibleCategoryProviders, townIdVariants } from "./services/providers-service.js?v=10.2";
import { phoneHref, whatsappHref } from "./contact-links.js";
import { normalizeSearch, showNotice } from "./ui.js";

const params = new URLSearchParams(location.search);
const townId = params.get("town");
const regionId = params.get("region");
const nationwide = !townId && !regionId && params.get("scope") === "lebanon";
const categoryId = params.get("category");
const specialtyId = params.get("specialty");
const searchTerm = String(params.get("term") || "").trim().slice(0, 40);
const container = document.querySelector("#providers");
const localizedName = item => window.AnaBadeI18n?.name(item) || item?.nameAr || item?.nameEn || "";
const isEnglish = () => window.AnaBadeI18n?.language() === "en";

function searchableTerm(value) {
  return normalizeSearch(String(value || ""))
    .replace(/[^a-z0-9\u0600-\u06ff]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function providerTermScore(provider, term) {
  const needle = searchableTerm(term);
  if (!needle || !Array.isArray(provider.providedItems)) return 0;
  return provider.providedItems.reduce((best, value) => {
    const candidate = searchableTerm(value);
    if (!candidate) return best;
    if (candidate === needle) return Math.max(best, 3);
    if (candidate.includes(needle) || needle.includes(candidate)) return Math.max(best, 2);
    const tokens = needle.split(" ").filter(Boolean);
    if (tokens.length && tokens.every(token => candidate.includes(token))) return Math.max(best, 1);
    return best;
  }, 0);
}

function distanceFromTown(origin, town) {
  const coordinates = [origin, town].flatMap(item => [
    item.latitude ?? item.lat ?? item.location?.latitude,
    item.longitude ?? item.lng ?? item.location?.longitude
  ]);
  if (!coordinates.every(Number.isFinite)) return Infinity;
  const [lat1, lon1, lat2, lon2] = coordinates.map(value => value * Math.PI / 180);
  return Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2;
}

function groupHeading(title, count) {
  const heading = document.createElement("div");
  heading.className = "providers-group-heading";
  const name = document.createElement("h2");
  const badge = document.createElement("b");
  name.textContent = title;
  badge.textContent = String(count);
  heading.append(name, badge);
  return heading;
}

function actionLink(label, href, className, icon, external = false) {
  if (!href) return "";
  const target = external ? ' target="_blank" rel="noopener"' : "";
  const shortLabel = className === "whatsapp-button" ? (isEnglish() ? "WhatsApp" : "واتساب") : (isEnglish() ? "Call" : "اتصال");
  return `<a class="contact-button ${className}" href="${href}" aria-label="${label}"${target}><span class="contact-icon" aria-hidden="true">${icon}</span><span>${shortLabel}</span></a>`;
}

const phoneIcon = '<svg viewBox="0 0 24 24" focusable="false"><path d="M6.6 10.8c1.7 3.3 3.3 4.9 6.6 6.6l2.2-2.2c.3-.3.7-.4 1.1-.2 1.2.4 2.5.6 3.8.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.7 21 3 13.3 3 3.7c0-.6.4-1 1-1h3.4c.6 0 1 .4 1 1 0 1.3.2 2.6.6 3.8.1.4 0 .8-.2 1.1l-2.2 2.2Z"/></svg>';
const whatsappIcon = '<svg viewBox="0 0 24 24" focusable="false"><path d="M20.5 3.5A11.8 11.8 0 0 0 12.1 0C5.6 0 .3 5.3.3 11.8c0 2.1.5 4.1 1.6 5.9L.2 24l6.4-1.7c1.7.9 3.6 1.4 5.5 1.4 6.5 0 11.8-5.3 11.8-11.8 0-3.2-1.2-6.1-3.4-8.4Zm-8.4 18.2c-1.8 0-3.5-.5-5-1.4l-.4-.2-3.8 1 1-3.7-.2-.4a9.8 9.8 0 1 1 8.4 4.7Zm5.4-7.3c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.7.2-.2.3-.8.9-1 1.1-.2.2-.4.2-.7.1-1.8-.9-3-1.6-4.2-3.7-.3-.5.3-.5.9-1.7.1-.2 0-.4 0-.6l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.2-1.2 2.9 0 1.7 1.2 3.3 1.4 3.5.2.2 2.4 3.7 5.9 5.2.8.4 1.5.6 2 .7.8.3 1.6.2 2.2.1.7-.1 1.7-.7 2-1.4.2-.7.2-1.3.2-1.4-.2-.1-.4-.2-.7-.3Z"/></svg>';

function stablePalette(value) {
  let hash = 0;
  for (const character of value) hash = ((hash << 5) - hash + character.codePointAt(0)) | 0;
  return (hash >>> 0) % 6;
}

function createGeneratedLogo(element, name, service) {
  element.classList.add("generated-logo", `generated-logo-${stablePalette(name)}`);
  element.textContent = "";
  const mark = document.createElement("span");
  mark.className = "generated-logo-mark";
  mark.textContent = name.trim().charAt(0) || "أ";
  const title = document.createElement("strong");
  title.textContent = name;
  const subtitle = document.createElement("small");
  subtitle.textContent = service;
  element.append(mark, title, subtitle);
}

const logos = window.IntersectionObserver && new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    target.style.backgroundImage = target.dataset.logo;
    logos.unobserve(target);
  }
}, {rootMargin:"320px"});

async function loadLabels() {
  const directory = await fetch("/js/search-directory.json?v=1", {signal:window.AbortSignal?.timeout?.(1500)})
    .then(response => response.json()).catch(() => null);
  const find = (key, id, fallback) => directory?.[key]?.find?.(item => item.id === id) || fallback(id);
  return Promise.all([
    townId ? find("towns", townId, getTownById) : nationwide ? {nameAr:"لبنان", nameEn:"Lebanon"} : find("regions", regionId, getRegionById),
    find("categories", categoryId, getCategoryById),
    specialtyId ? find("specialties", specialtyId, getSpecialtyById) : null
  ]);
}

if ((!townId && !regionId && !nationwide) || !categoryId) {
  showNotice(container, "الاختيارات غير مكتملة.", "ارجع واختر الفئة والمنطقة والبلدة أولاً.", true);
} else {
  try {
    const [[place, category, specialty], candidatesForService, regionTowns] = await Promise.all([
      loadLabels(),
      getVisibleCategoryProviders(categoryId, specialtyId),
      townId ? null : nationwide ? getAllActiveTowns() : getActiveTownsByRegion(regionId)
    ]);
    if (!place || !category || (specialtyId && !specialty)) throw new Error("Selection not found");
    const parentId = townId ? place.regionId : regionId;
    let allProviders = [];
    if (townId) {
      const localIds = new Set(townIdVariants(place));
      allProviders = candidatesForService.filter(provider => localIds.has(provider.townId) &&
        (!provider.regionId || provider.regionId === parentId));
    }
    const expanded = Boolean(townId && !allProviders.length && parentId);
    const regionalSearch = !townId || expanded;
    let scope = place;
    let towns = [place];
    const townByProvider = new Map();
    if (regionalSearch) {
      const [area, activeTowns] = await Promise.all([
        expanded ? getRegionById(parentId) : place,
        regionTowns || getActiveTownsByRegion(parentId)
      ]);
      scope = area || place;
      const origin = activeTowns.find(town => town.id === townId) || place;
      towns = activeTowns.sort((a, b) => localizedName(a).localeCompare(localizedName(b), isEnglish() ? "en" : "ar"));
      const byId = new Map(towns.map(town => [town.id, town]));
      const aliases = new Map();
      for (const town of towns) {
        for (const key of townIdVariants(town)) {
          if (!aliases.has(key)) aliases.set(key, []);
          aliases.get(key).push(town);
        }
      }
      allProviders = candidatesForService.filter(provider => {
        const exact = byId.get(provider.townId);
        const candidates = exact ? [exact] : aliases.get(provider.townId) || [];
        const matches = candidates.filter(town => !provider.regionId || town.regionId === provider.regionId);
        if (matches.length !== 1 || matches[0].id === townId) return false;
        townByProvider.set(provider.id, matches[0]);
        return true;
      }).sort((a, b) => {
        if (expanded) {
          const distanceA = distanceFromTown(origin, townByProvider.get(a.id));
          const distanceB = distanceFromTown(origin, townByProvider.get(b.id));
          if (distanceA !== distanceB) return distanceA - distanceB;
        }
        return String(a.name || "").localeCompare(String(b.name || ""), "ar");
      });
    }
    const serviceLabel = localizedName(specialty || category);
    const townSearch = new URLSearchParams({ region: regionalSearch ? regionId : place.regionId, category: categoryId });
    if (specialtyId) townSearch.set("specialty", specialtyId);
    if (searchTerm) townSearch.set("term", searchTerm);
    const townsUrl = `providers.html?${townSearch}`;
    if (expanded) {
      document.querySelector(".inner-page").classList.add("expanded-results");
    }
    if (regionalSearch) {
      document.querySelector(".breadcrumbs").hidden = true;
      const backLink = document.querySelector("#specialties-back-link");
      if (backLink) backLink.textContent = isEnglish() ? "Back to search" : "العودة للبحث";
    } else {
      const categoriesUrl = `categories.html?town=${encodeURIComponent(townId)}`;
      const specialtiesUrl = `specialties.html?town=${encodeURIComponent(townId)}&category=${encodeURIComponent(categoryId)}`;
      document.querySelector("#towns-link").href = townsUrl;
      document.querySelector("#categories-link").href = categoriesUrl;
      document.querySelector("#specialties-link").href = specialtiesUrl;
      document.querySelector("#specialties-back-link")?.setAttribute("href", specialtiesUrl);
    }

    function renderResults(selectedTown = "") {
      const providers = selectedTown ? allProviders.filter(provider => townByProvider.get(provider.id)?.id === selectedTown) : allProviders;
      const rankedProviders = searchTerm ? providers.map(provider => ({ provider, score:providerTermScore(provider, searchTerm) }))
        .sort((a, b) => b.score - a.score) : providers.map(provider => ({ provider, score:0 }));
      const matchingCount = rankedProviders.filter(entry => entry.score > 0).length;
      if (expanded && providers.length) {
        const message = document.querySelector("#expanded-search");
        message.textContent = isEnglish() ? `No results in ${localizedName(place)}.` : `ما لقينا نتائج في ${localizedName(place)}.`;
        message.hidden = false;
      }

      const townName = localizedName(towns.find(town => town.id === selectedTown) || scope);
      document.querySelector("#providers-title").textContent = isEnglish() ? `${serviceLabel} in ${townName}` : `${serviceLabel} في ${townName}`;
      const subtitle = document.querySelector("#providers-subtitle");
      const termLabel = "\u2068" + searchTerm + "\u2069";
      subtitle.textContent = !providers.length || !searchTerm ? "" : matchingCount
        ? (isEnglish() ? `Matches for “${termLabel}” (${matchingCount})` : `نتائج مطابقة لـ «${termLabel}» (${matchingCount})`)
        : (isEnglish() ? `“${termLabel}” unconfirmed · Alternatives` : `«${termLabel}» غير مؤكّد · خيارات بديلة`);
      document.querySelector("#providers-count").textContent = String(providers.length);
      logos?.disconnect();
      container.innerHTML = "";
      container.removeAttribute("aria-busy");

      if (!providers.length) {
        showNotice(
          container,
          isEnglish() ? "No providers found here." : "ما لقينا مقدّمي خدمة هون.",
          nationwide ? (isEnglish() ? "Try a different service." : "جرّب خدمة تانية.") : (isEnglish() ? "You can search for the same service across Lebanon." : "فيك تفتّش عن نفس الخدمة بكل لبنان.")
        );
        const browseTowns = document.createElement("a");
        browseTowns.className = "back-link";
        const countrySearch = new URLSearchParams(townSearch);
        countrySearch.delete("region");
        countrySearch.set("scope", "lebanon");
        browseTowns.href = nationwide ? "index.html#smart-search-title" : "providers.html?" + countrySearch;
        browseTowns.textContent = nationwide ? (isEnglish() ? "Back to search" : "العودة للبحث") : (isEnglish() ? "Search all Lebanon" : "فتّش بكل لبنان");
        container.append(browseTowns);
      } else {
        rankedProviders.forEach(({ provider, score }, index) => {
          if (matchingCount && index === matchingCount) {
            container.append(groupHeading(isEnglish() ? "Other options" : "خيارات أخرى", providers.length - matchingCount));
          }
          const card = document.createElement("article");
          card.className = `provider-card${score > 0 ? " provider-card-matched" : ""}`;
          const specialtyPart = specialtyId ? `&specialty=${encodeURIComponent(specialtyId)}` : "";
          const profileUrl = `provider.html?id=${encodeURIComponent(provider.id)}&town=${encodeURIComponent(townByProvider.get(provider.id)?.id || townId)}&category=${encodeURIComponent(categoryId)}${specialtyPart}`;
          const call = phoneHref(provider.phone);
          const whatsapp = whatsappHref(provider.whatsapp || provider.phone);
          card.innerHTML = `<a class="provider-logo-link" href="${profileUrl}"><span class="provider-avatar" aria-hidden="true"></span></a><h2><a class="provider-name-link" href="${profileUrl}"></a></h2><div class="contact-actions">${actionLink(isEnglish() ? "Message on WhatsApp" : "مراسلة واتساب", whatsapp, "whatsapp-button", whatsappIcon, true)}${actionLink(isEnglish() ? "Call now" : "اتصل الآن", call, "call-button", phoneIcon)}</div>`;
          const avatar = card.querySelector(".provider-avatar");
          const providerName = provider.name || "مقدّم خدمة";
          if (provider.imageUrl) {
            avatar.classList.add("has-image");
            const image = `url(${JSON.stringify(provider.imageUrl)})`;
            if (!logos || index < 4) avatar.style.backgroundImage = image;
            else {
              avatar.dataset.logo = image;
              logos.observe(avatar);
            }
          } else {
            createGeneratedLogo(avatar, providerName, serviceLabel);
          }
          card.querySelector(".provider-name-link").textContent = providerName;
          if (regionalSearch) {
            const townLabel = document.createElement("p");
            townLabel.className = "result-town-label";
            townLabel.textContent = localizedName(townByProvider.get(provider.id));
            card.querySelector("h2").after(townLabel);
          }
          card.querySelector(".provider-logo-link").setAttribute("aria-label", `فتح بروفايل ${providerName}`);
          container.append(card);
          trackCard(card,provider.id);
        });
      }
    }

    if (regionalSearch && allProviders.length) {
      const counts = new Map();
      for (const provider of allProviders) {
        const id = townByProvider.get(provider.id)?.id;
        counts.set(id, (counts.get(id) || 0) + 1);
      }
      const filter = document.querySelector("#results-town-filter");
      const select = filter.querySelector("select");
      filter.firstElementChild.textContent = isEnglish() ? "Filter by town" : "فلتر حسب البلدة";
      select.add(new Option(`${isEnglish() ? "All towns" : "كل البلدات"} (${allProviders.length})`, ""));
      for (const town of towns) {
        if (counts.has(town.id)) select.add(new Option(`${localizedName(town)} (${counts.get(town.id)})`, town.id));
      }
      select.addEventListener("change", () => renderResults(select.value));
      filter.hidden = expanded && counts.size < 2;
    }
    renderResults();
  } catch (error) {
    console.error(error);
    showNotice(container, isEnglish() ? "We could not load the providers." : "ما قدرنا نحمّل مقدّمي الخدمة.", isEnglish() ? "Please refresh the page and try again." : "حدّث الصفحة وحاول مجدداً.", true);
  }
}
