import { getProviderById } from "./services/providers-service.js";
import { isProviderVisible } from "./listing-term.js";
import { trackProfile } from "./business-activity.js";
import { recordContactClick } from "./services/contact-stats-service.js";
import { phoneHref, whatsappHref } from "./contact-links.js";

const id = document.body.dataset.id;
const ar = document.documentElement.lang === "ar";
const actions = document.querySelector("#actions");
function inactive() {
  document.querySelector("article").hidden = true;
  document.querySelector("#inactive").hidden = false;
}
function action(href, label, type) {
  if (!href) return;
  const link = document.createElement("a");
  link.href = href;
  link.className = "contact-button " + type + "-button";
  link.textContent = label;
  link.addEventListener("click", () => recordContactClick().catch(()=>{}));
  actions.append(link);
}
async function load() {
  const provider = await getProviderById(id);
  if (!provider || !isProviderVisible(provider)) return inactive();
  trackProfile(id);
  const logo = document.querySelector("#logo");
  if (/^https:\/\//i.test(provider.imageUrl)) {
    logo.onload = () => { logo.hidden = false; };
    logo.src = provider.imageUrl;
  }
  action(whatsappHref(provider.whatsapp),ar?"واتساب":"WhatsApp","whatsapp");
  action(phoneHref(provider.phone),ar?"اتصال":"Call","call");
  if (/^https:\/\//i.test(provider.googleMapsUrl))
    action(provider.googleMapsUrl,ar?"الخريطة":"Map","map");
  const list = document.querySelector("ul");
  for (const item of (provider.providedItems || []).slice(0,10)) {
    if (typeof item !== "string" || !item.trim()) continue;
    const li = document.createElement("li");
    li.dir = "auto";
    li.textContent = item;
    list.append(li);
  }
  list.parentElement.hidden = !list.childElementCount;
}
load().catch(error => {
  if (error.code === "permission-denied") inactive();
  else console.warn("Live profile unavailable",error.code);
});
