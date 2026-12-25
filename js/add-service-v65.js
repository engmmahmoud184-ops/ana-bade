import { businessVideo } from "./business-video.js?v=1";
import { getActiveRegions } from "./services/regions-service.js";
import { getActiveTownsByRegion } from "./services/towns-service.js";
import { getActiveCategories } from "./services/categories-service.js";
import { getActiveSpecialtiesByCategory } from "./services/specialties-service.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js";
import { app } from "./firebase.js";
import { submitProviderRequest } from "./services/provider-requests-service.js?v=11.6";
import { createPaymentIdentity } from "./payment-reference.js?v=10.0.8";
import { prepareBusinessImage } from "./prepare-business-image.js";

if (document.documentElement.lang === "en" || window.AnaBadeI18n?.language() === "en") {
  document.querySelector('label[for="video-url"]').textContent = "Business video (optional)";
  document.querySelector("#video-help").textContent = "Full public video link from YouTube, Instagram, Facebook or TikTok.";
}
const form = document.querySelector("#provider-form");
const region = document.querySelector("#region");
const town = document.querySelector("#town");
const category = document.querySelector("#category");
const specialty = document.querySelector("#specialty");
const referralInput = document.querySelector("#referral-code");
const button = document.querySelector("#submit-button");
const status = document.querySelector("#form-status");
const uploadProgress = document.querySelector("#request-upload-progress");
const imageInput = document.querySelector("#business-image");
const imagePreviewWrap = document.querySelector("#image-preview-wrap");
const imagePreview = document.querySelector("#image-preview");
const providedItemInput = document.querySelector("#provided-item-input");
const providedItemsList = document.querySelector("#provided-items-list");
const providedItemsStatus = document.querySelector("#provided-items-status");
const providedItemsCount = document.querySelector("#provided-items-count");
const addProvidedItemButton = document.querySelector("#add-provided-item");
const providedItems = [];
let previewUrl = "";
let imagePreparation = null;

function showSubmissionProgress({ stage, percent }) {
  const en = document.documentElement.lang === "en";
  uploadProgress.hidden = stage !== "upload";
  if (stage === "upload") {
    uploadProgress.value = percent;
    const message = en ? `Uploading image… ${percent}%` : `جارٍ رفع الصورة… ${percent}%`;
    uploadProgress.setAttribute("aria-valuetext", message);
    status.textContent = message;
  } else {
    status.textContent = stage === "prepare"
      ? (en ? "Preparing the image…" : "جارٍ تجهيز الصورة…")
      : (en ? "Submitting your request…" : "جارٍ إرسال الطلب…");
  }
}

referralInput.addEventListener("input", () => { referralInput.value = referralInput.value.toUpperCase(); });

function clearSelectedImage() {
  imageInput.value = "";
  imagePreparation = null;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = "";
  imagePreview.removeAttribute("src");
  imagePreviewWrap.classList.add("hidden");
}

imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (!file) return clearSelectedImage();
  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
  if (!allowedTypes.includes(file.type) || file.size > 3 * 1024 * 1024) {
    clearSelectedImage();
    status.textContent = "اختر صورة JPEG أو PNG أو WebP لا يتجاوز حجمها 3MB.";
    return;
  }
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  imagePreview.src = previewUrl;
  imagePreviewWrap.classList.remove("hidden");
  status.textContent = "";
  imagePreparation = prepareBusinessImage(file).then(image => ({ image }), error => ({ error }));
});

document.querySelector("#remove-image").addEventListener("click", clearSelectedImage);

function normalizedProvidedItem(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("ar");
}

function renderProvidedItems() {
  providedItemsList.replaceChildren();
  providedItems.forEach((item, index) => {
    const chip = document.createElement("span");
    chip.className = "provided-item-chip";
    const label = document.createElement("span");
    label.textContent = item;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", `إزالة ${item}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      providedItems.splice(index, 1);
      providedItemsStatus.textContent = "تمت إزالة البند.";
      renderProvidedItems();
      providedItemInput.focus();
    });
    chip.append(label, remove);
    providedItemsList.append(chip);
  });
  providedItemsCount.textContent = String(providedItems.length);
  const full = providedItems.length >= 10;
  providedItemInput.disabled = full;
  addProvidedItemButton.disabled = full;
  if (full) providedItemsStatus.textContent = "وصلت إلى الحد الأقصى: 10 بنود.";
}

function addProvidedItem() {
  const item = providedItemInput.value.trim().replace(/\s+/g, " ");
  providedItemInput.setCustomValidity("");
  if (!item) return true;
  if (item.length < 2) {
    providedItemsStatus.textContent = "اكتب بنداً من حرفين على الأقل.";
    providedItemInput.setCustomValidity("اكتب بنداً من حرفين على الأقل.");
    providedItemInput.reportValidity();
    return false;
  }
  if (providedItems.length >= 10) {
    providedItemsStatus.textContent = "يمكنك إضافة 10 بنود كحد أقصى.";
    return false;
  }
  const normalized = normalizedProvidedItem(item);
  if (providedItems.some(existing => normalizedProvidedItem(existing) === normalized)) {
    providedItemsStatus.textContent = "هذا البند مضاف بالفعل.";
    providedItemInput.value = "";
    return true;
  }
  providedItems.push(item);
  providedItemInput.value = "";
  providedItemsStatus.textContent = "تمت إضافة البند.";
  renderProvidedItems();
  return true;
}

addProvidedItemButton.addEventListener("click", () => {
  if (addProvidedItem()) providedItemInput.focus();
});
providedItemInput.addEventListener("input", () => providedItemInput.setCustomValidity(""));
providedItemInput.addEventListener("keydown", event => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  if (addProvidedItem()) providedItemInput.focus();
});

function setOptions(select, items, placeholder) {
  select.replaceChildren(new Option(placeholder, ""));
  items.forEach(item => select.add(new Option(item.nameEn ? `${item.nameAr} — ${item.nameEn}` : item.nameAr, item.id)));
  select.disabled = items.length === 0;
}

async function loadInitialData() {
  try {
    const [regions, categories] = await Promise.all([getActiveRegions(), getActiveCategories()]);
    setOptions(region, regions, "اختر المنطقة");
    setOptions(category, categories, "اختر الفئة");
  } catch (error) {
    status.textContent = "تعذر تحميل الخيارات. تحقق من الاتصال وحاول مجدداً.";
  }
}

region.addEventListener("change", async () => {
  town.disabled = true; town.replaceChildren(new Option("جارٍ تحميل البلدات…", ""));
  if (!region.value) return setOptions(town, [], "اختر المنطقة أولاً");
  try { setOptions(town, await getActiveTownsByRegion(region.value), "اختر البلدة"); }
  catch { setOptions(town, [], "تعذر تحميل البلدات"); }
});

category.addEventListener("change", async () => {
  specialty.disabled = true; specialty.replaceChildren(new Option("جارٍ تحميل الاختصاصات…", ""));
  if (!category.value) return setOptions(specialty, [], "اختر الفئة أولاً");
  try { setOptions(specialty, await getActiveSpecialtiesByCategory(category.value), "اختر الاختصاص"); }
  catch { setOptions(specialty, [], "تعذر تحميل الاختصاصات"); }
});

const websiteInput = document.querySelector("#business-website");
websiteInput.addEventListener("input", () => websiteInput.setCustomValidity(""));

function normalizeWebsite(value) {
  const input = value.trim();
  if (!input) return "";
  const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  if (/\s/.test(input) || !url.hostname.includes(".") || url.username || url.password || url.href.length > 500) {
    throw new Error("Invalid website");
  }
  return url.href;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (button.disabled) return;
  if (document.querySelector("#company-site-trap").value) return;
  let websiteUrl;
  try {
    websiteUrl = normalizeWebsite(websiteInput.value);
  } catch {
    websiteInput.setCustomValidity(document.documentElement.lang === "en"
      ? "Enter a valid website, such as www.example.com."
      : "أدخل عنوان موقع صالح، مثل www.example.com.");
    websiteInput.reportValidity();
    return;
  }
  if (providedItemInput.value.trim() && !addProvidedItem()) {
    providedItemInput.focus();
    return;
  }
  button.disabled = true;
  try {
    const code = referralInput.value.trim().toUpperCase();
    const en = document.documentElement.lang === "en";
    const videoInput = document.querySelector("#video-url");
    const video = businessVideo(videoInput.value);
    if (videoInput.value.trim() && !video) {
      status.textContent = en ? "Paste the full public video URL. Open short links in a browser and copy the final address." : "ضع رابط الفيديو العام الكامل. للرابط المختصر، افتحه بالمتصفّح وانسخ العنوان النهائي.";
      videoInput.focus();
      button.disabled = false;
      return;
    }
    let hasDiscount = false;
    if (code) {
      status.textContent = en ? "Checking your discount code…" : "جارٍ التحقّق من رمز الخصم…";
      const checkDiscount = httpsCallable(getFunctions(app), "checkRegistrationDiscount");
      const { data: result } = await checkDiscount({ code });
      if (result?.eligible !== true) {
        status.textContent = en ? "This discount code is invalid or inactive. Check it or leave the field blank." : "رمز الخصم غير صالح أو غير مفعّل. تأكّد منه أو اترك الحقل فارغًا.";
        button.disabled = false;
        referralInput.focus();
        return;
      }
      hasDiscount = true;
    }
    const identity = createPaymentIdentity({providerName:document.querySelector("#name").value,regionLabel:region.options[region.selectedIndex]?.text,townLabel:town.options[town.selectedIndex]?.text,specialtyLabel:specialty.options[specialty.selectedIndex]?.text});
    const data = {
      name:document.querySelector("#name").value, regionId:region.value, townId:town.value,
      categoryId:category.value, specialtyId:specialty.value,
      phone:document.querySelector("#phone").value, whatsapp:document.querySelector("#whatsapp").value,
      address:document.querySelector("#address").value, googleMapsUrl:document.querySelector("#google-maps-url").value,
      websiteUrl, email:document.querySelector("#business-email").value,
      facebookUrl:document.querySelector("#facebook-url").value, instagramUrl:document.querySelector("#instagram-url").value,
      videoUrl:video?.original || "",
      youtubeUrl:document.querySelector("#youtube-url").value, tiktokUrl:document.querySelector("#tiktok-url").value,
      referralCode:code, hasDiscount, paymentReference:identity.paymentReference, paymentDescription:identity.paymentDescription,
      description:document.querySelector("#description").value, providedItems:[...providedItems]
    };
    let image = null;
    if (imagePreparation) {
      showSubmissionProgress({ stage:"prepare" });
      const prepared = await imagePreparation;
      if (prepared.error) throw prepared.error;
      image = prepared.image;
    }
    await submitProviderRequest(data, image, showSubmissionProgress);
    if (hasDiscount) {
      document.querySelector("#success-registration-fee").textContent = en
        ? "USD 5 discount · Amount due: USD 10 for two years."
        : "خصم 5 دولارات · المبلغ المطلوب 10 دولارات لمدة سنتين.";
    }
    document.querySelector("#success-reference").textContent = identity.paymentReference;
    document.querySelector(".management-heading").classList.add("hidden");
    form.classList.add("hidden");
    document.querySelector("#success").classList.remove("hidden");
    const successTitle = document.querySelector("#success-title");
    successTitle.focus({ preventScroll:true });
    window.scrollTo(0, 0);
  } catch (error) {
    console.error(error);
    uploadProgress.hidden = true;
    const en = document.documentElement.lang === "en";
    status.textContent = error.message === "image-processing-failed"
      ? (en ? "We couldn’t prepare the image. Try another one or remove it and resubmit." : "تعذّر تجهيز الصورة. جرّب صورة تانية أو احذفها وأعد الإرسال.")
      : (en ? "We couldn’t submit your request. Please try again." : "تعذّر إرسال الطلب. حاول مجدداً.");
    button.disabled = false;
  }
});

document.querySelector("#copy-reference").addEventListener("click",async()=>{const value=document.querySelector("#success-reference").textContent;try{await navigator.clipboard.writeText(value);document.querySelector("#copy-status").textContent="تم نسخ رقم الطلب.";}catch{document.querySelector("#copy-status").textContent="حدّد الرقم وانسخه يدوياً.";}});

loadInitialData();
