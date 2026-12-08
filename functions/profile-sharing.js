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

async function createShareCard(name, imageUrl) {
  const background = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="1200" height="630" fill="#f5faf6"/>
    <rect width="480" height="630" fill="#e5f2e8"/>
    <path d="M0 0h1200v14H0z" fill="#126641"/>
    <path d="M480 14v616" stroke="#c7ddcd" stroke-width="2"/>
    <rect x="44" y="105" width="392" height="392" rx="42" fill="#fff" stroke="#c7ddcd" stroke-width="2"/>
    <rect x="648" y="218" width="384" height="384" rx="38" fill="#fff" stroke="#c7ddcd" stroke-width="2"/>
  </svg>`);
  const titleLines = name.replace(/\s+\|\s+/, "\n").split("\n", 2);
  const titleOptions = { size:61, color:"#12372b", maxWidth:648, maxHeight:titleLines.length === 1 ? 78 : 51, bold:true, singleLine:true };
  const [logo, business, title, arabic, english, siteLabel] = await Promise.all([
    sharp(brandImage).resize(358,358,{ fit:"contain", background:"#fff" }).png().toBuffer(),
    (async () => {
      const image = await readBusinessImage(imageUrl);
      if (!image) return null;
      try {
        return await sharp(image, { limitInputPixels:16000000 }).rotate()
          .resize(350, 350, { fit:"contain", background:"#ffffff" }).png().toBuffer();
      } catch {
        return null;
      }
    })(),
    Promise.all(titleLines.map(line => textLayer(line, titleOptions))),
    textLayer("على دليل أنا بدي", { size:27, color:"#126641", maxWidth:630, maxHeight:42, bold:true, singleLine:true }),
    textLayer("On the ANA BADDE Directory", { size:22, color:"#415b4d", maxWidth:630, maxHeight:32, singleLine:true }),
    textLayer("ANABADDE.COM", { size:37, color:"#126641", maxWidth:402, maxHeight:54, bold:true, singleLine:true })
  ]);
  const businessLayer = business
    ? { input:business, left:665, top:235 }
    : center(await textLayer([...name.trim()][0] || "أ", { size:150, color:"#126641", maxWidth:260, maxHeight:250, bold:true }), 840, 410);
  return sharp(background).composite([
    { input:logo, left:61, top:122 }, businessLayer,
    ...title.map((line, index) => center(line, 840, title.length === 1 ? 78 : 54 + index * 56)),
    center(arabic, 840, 151), center(english, 840, 190), center(siteLabel, 240, 553)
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
    const snapshot = await getFirestore().collection("providers").doc(id).get();
    const provider = snapshot.data();
    if (provider?.isActive !== true) {
      response.status(404).send("Profile unavailable.");
      return;
    }
    const name = (typeof provider.name === "string" ? provider.name.trim().slice(0, 180) : "") || "مقدّم خدمة";
    const profileUrl = new URL("/provider.html", site);
    profileUrl.searchParams.set("id", id);
    const forwardedHost = request.get("x-forwarded-host")?.split(",")[0].trim();
    const shareHost = [forwardedHost, request.hostname].find(host => shareHosts.has(host));
    const shareUrl = new URL(shareHost ? `https://${shareHost}/p` : shareEndpoint);
    shareUrl.searchParams.set("id", id);
    if (["2", "3", "4"].includes(request.query.v)) shareUrl.searchParams.set("v", request.query.v);
    const imageUrl = new URL(shareUrl);
    imageUrl.searchParams.set("image", "1");
    response.set("Cache-Control", "public, max-age=300");
    if (request.query.image === "profile") {
      const source = await readBusinessImage(provider.imageUrl);
      if (!source) {
        response.set("Cache-Control", "no-store").status(404).send("Image unavailable.");
        return;
      }
      const image = await createProfileThumbnail(source);
      response.set("Cache-Control", "public, max-age=300").type("webp").send(image);
    } else if (request.query.image === "1") {
      response.type("jpeg").send(await createShareCard(name, provider.imageUrl));
    } else {
      response.type("html").send(sharePage(profileUrl.href, shareUrl.href, imageUrl.href, name));
    }
  } catch (error) {
    console.error("Profile sharing failed.", error.code || error.name);
    response.set("Cache-Control", "no-store").status(503).send("Sharing preview unavailable.");
  }
});
