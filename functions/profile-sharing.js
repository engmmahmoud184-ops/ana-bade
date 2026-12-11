const path = require("node:path");
const sharp = require("sharp");
const { getFirestore } = require("firebase-admin/firestore");
const { onRequest } = require("firebase-functions/v2/https");

const site = "https://anabadde.com";
const shareEndpoint = "https://us-central1-anabade.cloudfunctions.net/shareProvider";
const shareHosts = new Set(["share.anabadde.com", "anabade-share.web.app", "anabade-share.firebaseapp.com"]);
const brandImage = path.join(__dirname, "assets", "ana-bade-logo.png");
const fontfile = path.join(__dirname, "assets", "NotoSansArabic.ttf");
const width = 1200;
const height = 630;

function escapeMarkup(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function publicImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
    if (url.hostname === "firebasestorage.googleapis.com" &&
      /^\/v0\/b\/anabade\.(?:firebasestorage\.app|appspot\.com)\/o\//.test(url.pathname)) return url;
    if (url.origin === site && url.pathname.startsWith("/assets/")) return url;
  } catch {
    // Missing or unsupported image URLs receive the initials tile.
  }
  return null;
}

async function readBusinessImage(value) {
  const url = publicImageUrl(value);
  if (!url) return null;
  const maxBytes = 4 * 1024 * 1024;
  try {
    const response = await fetch(url, { redirect:"error", signal:AbortSignal.timeout(4000) });
    if (!response.ok || !/^image\/(?:png|jpeg|webp|gif|avif)(?:;|$)/i.test(response.headers.get("content-type") || "")
      || Number(response.headers.get("content-length")) > maxBytes) {
      await response.body?.cancel();
      return null;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  } catch {
    return null;
  }
}

async function textLayer(value, { size, color, maxWidth, maxHeight, bold = false, singleLine = false }) {
  const markup = `<span foreground="${color}">${escapeMarkup(value)}</span>`;
  const text = sharp({ text:{
    text:markup, font:`Noto Sans Arabic ${bold ? "Bold " : ""}${size}`,
    fontfile, width:singleLine ? undefined : maxWidth, align:"centre", rgba:true
  } });
  const { data, info } = await text.png().toBuffer({ resolveWithObject:true });
  if (info.height <= maxHeight && info.width <= maxWidth) return { input:data, width:info.width, height:info.height };
  const resized = await sharp(data).resize({ width:maxWidth, height:maxHeight, fit:"inside" }).png().toBuffer({ resolveWithObject:true });
  return { input:resized.data, width:resized.info.width, height:resized.info.height };
}

function center(layer, x, y) {
  return { input:layer.input, left:Math.round(x - layer.width / 2), top:Math.round(y - layer.height / 2) };
}

function createProfileThumbnail(source) {
  return sharp(source, { limitInputPixels:16000000 }).rotate()
    .resize({ width:900, height:900, fit:"inside", withoutEnlargement:true })
    .webp({ quality:87 }).toBuffer();
}

function classificationLine(specialty, town, language) {
  const key = language === "ar" ? "nameAr" : "nameEn";
  return [specialty?.[key], town?.[key]].filter(value => typeof value === "string" && value.trim())
    .map(value => value.trim().slice(0, 100)).join(" · ");
}

async function getPublicClassification(db, collection, id) {
  if (typeof id !== "string" || !id || id.includes("/")) return null;
  try {
    const snapshot = await db.collection(collection).doc(id).get();
    const data = snapshot.data();
    return data?.isActive === true ? data : null;
  } catch (error) {
    console.error("Classification unavailable for sharing.", error.code || error.name);
    return null;
  }
}

async function createShareCard(name, imageUrl, { town, specialty } = {}) {
  const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="1200" height="630" fill="#f5faf6"/>
    <rect x="678" width="522" height="630" fill="#e0efe4"/>
    <path d="M0 0h1200v12H0z" fill="#13754b"/>
    <rect x="718" y="93" width="442" height="442" rx="38" fill="#fff" stroke="#c4dacb" stroke-width="2"/>
    <path d="M70 451h538" stroke="#c4dacb" stroke-width="2"/>
    <rect x="79" y="485" width="103" height="103" rx="18" fill="#fff"/>
  </svg>`);
  const titleLines = name.replace(/\s+\|\s+/, "\n").split("\n").map(line => line.trim()).filter(Boolean);
  const titleOptions = { size:61, color:"#0e392a", maxWidth:598, maxHeight:titleLines.length > 1 ? 55 : 79, bold:true, singleLine:true };
  const ar = classificationLine(specialty, town, "ar");
  const en = classificationLine(specialty, town, "en");
  const [logo, business, title, footerArabic, footerEnglish, siteLabel] = await Promise.all([
    sharp(brandImage).resize(92,92,{ fit:"contain", background:"#fff" }).png().toBuffer(),
    (async () => {
      const image = await readBusinessImage(imageUrl);
      if (!image) return null;
      try {
        return await sharp(image, { limitInputPixels:16000000 }).rotate()
          .resize(406,406,{ fit:"contain", background:"#fff" }).png().toBuffer();
      } catch {
        return null;
      }
    })(),
    Promise.all(titleLines.slice(0,2).map(line => textLayer(line, titleOptions))),
    textLayer("على دليل أنا بدي", { size:27, color:"#123e2e", maxWidth:350, maxHeight:39, bold:true, singleLine:true }),
    textLayer("On the ANA BADDE Directory", { size:19, color:"#3c5a4e", maxWidth:350, maxHeight:27, singleLine:true }),
    textLayer("anabadde.com", { size:17, color:"#13754b", maxWidth:350, maxHeight:23, bold:true, singleLine:true })
  ]);
  const businessLayer = business
    ? { input:business, left:736, top:111 }
    : center(await textLayer([...name.trim()][0] || "أ", { size:165, color:"#126641", maxWidth:335, maxHeight:260, bold:true }), 939, 314);
  const labels = await Promise.all([
    ar && textLayer(ar, { size:37, color:"#13754b", maxWidth:598, maxHeight:58, bold:true, singleLine:true }).then(line => center(line, 339, en ? 294 : 321)),
    en && textLayer(en, { size:29, color:"#3c5a4e", maxWidth:598, maxHeight:44, singleLine:true }).then(line => center(line, 339, ar ? 354 : 321))
  ]);
  const titleY = ar || en ? 200 : 260;
  return sharp(background).composite([
    businessLayer, { input:logo, left:85, top:491 },
    ...title.map((line, index) => center(line, 339, title.length === 1 ? titleY : titleY - 49 + index * 64)),
    ...labels.filter(Boolean),
    center(footerArabic, 364, 510), center(footerEnglish, 364, 546), center(siteLabel, 364, 574)
  ]).jpeg({ quality:87, mozjpeg:true }).toBuffer();
}

function sharePage(profileUrl, shareUrl, imageUrl, name) {
  const title = escapeMarkup(name);
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="أنا بدي | ANA BADDE">
  <meta property="og:url" content="${escapeMarkup(shareUrl)}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="على دليل أنا بدي | On the ANA BADDE Directory">
  <meta property="og:image" content="${escapeMarkup(imageUrl)}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${title}">
  <meta name="robots" content="noindex,follow">
  <link rel="canonical" href="${escapeMarkup(profileUrl)}">
  </head><body><main><h1>${title}</h1><a href="${escapeMarkup(profileUrl)}">فتح البروفايل | Open profile</a></main>
  <script>location.replace(document.querySelector("main a").href);</script></body></html>`;
}

exports.createShareCard = createShareCard;
exports.createProfileThumbnail = createProfileThumbnail;
exports.shareProvider = onRequest({ memory:"512MiB", maxInstances:5 }, async (request, response) => {
  if (!["GET", "HEAD"].includes(request.method)) {
    response.set("Allow", "GET, HEAD").sendStatus(405);
    return;
  }
  const id = request.query.id;
  if (typeof id !== "string" || !id || id.length > 180 || id.includes("/") || id === "." || id === "..") {
    response.status(400).send("Invalid profile.");
    return;
  }
  try {
    const db = getFirestore();
    const snapshot = await db.collection("providers").doc(id).get();
    const provider = snapshot.data();
    const expiryValue = provider?.listingExpiresAt;
    const expiry = expiryValue == null ? NaN
      : typeof expiryValue.toMillis === "function" ? expiryValue.toMillis() : new Date(expiryValue).getTime();
    const remaining = Number.isFinite(expiry) ? expiry - Date.now() : Infinity;
    if (provider?.isActive !== true || remaining <= 0) {
      response.set("Cache-Control", "no-store").status(404).send("Profile unavailable.");
      return;
    }
    const name = (typeof provider.name === "string" ? provider.name.trim().slice(0, 180) : "") || "مقدّم خدمة";
    const profileUrl = new URL("/provider.html", site);
    profileUrl.searchParams.set("id", id);
    const forwardedHost = request.get("x-forwarded-host")?.split(",")[0].trim();
    const shareHost = [forwardedHost, request.hostname].find(host => shareHosts.has(host));
    const shareUrl = new URL(shareHost ? `https://${shareHost}/p` : shareEndpoint);
    shareUrl.searchParams.set("id", id);
    if (["2", "3", "4", "5"].includes(request.query.v)) shareUrl.searchParams.set("v", request.query.v);
    const imageUrl = new URL(shareUrl);
    imageUrl.searchParams.set("image", "1");
    response.set("Cache-Control", `public, max-age=${Math.min(300, Math.floor(remaining / 1000))}`);
    if (request.query.image === "profile") {
      const source = await readBusinessImage(provider.imageUrl);
      if (!source) {
        response.set("Cache-Control", "no-store").status(404).send("Image unavailable.");
        return;
      }
      const image = await createProfileThumbnail(source);
      response.type("webp").send(image);
    } else if (request.query.image === "1") {
      const [town, specialty] = await Promise.all([
        getPublicClassification(db, "towns", provider.townId),
        getPublicClassification(db, "specialties", Array.isArray(provider.specialtyIds) ? provider.specialtyIds[0] : null)
      ]);
      response.type("jpeg").send(await createShareCard(name, provider.imageUrl, { town, specialty }));
    } else {
      response.type("html").send(sharePage(profileUrl.href, shareUrl.href, imageUrl.href, name));
    }
  } catch (error) {
    console.error("Profile sharing failed.", error.code || error.name);
    response.set("Cache-Control", "no-store").status(503).send("Sharing preview unavailable.");
  }
});
