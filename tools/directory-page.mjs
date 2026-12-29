export const route = (id,lang) => "/business/"+lang+"/p-"+id+".html";
const esc = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const origin = "https://anabadde.com";
export function render(p,labels,lang) {
  const ar = lang==="ar", other=ar?"en":"ar";
  const name = p.name.trim();
  const label = item => (ar ? item?.nameAr : item?.nameEn) || item?.nameAr || item?.nameEn;
  const town = labels.towns.get(p.townId);
  const city = label(town);
  const region = label(labels.regions.get(town?.regionId || p.regionId));
  const category = label(labels.categories.get(p.categoryId));
  const services = [...new Set((p.specialtyIds||[]).map(id=>label(labels.specialties.get(id))).filter(Boolean))];
  const specialty = services.join(ar?"، ":", ") || category || (ar?"خدمات":"Services");
  const location = [...new Set([city,region,ar?"لبنان":"Lebanon"].filter(Boolean))].join(ar?"، ":", ");
  const brand = ar?"أنا بدّي":"ANA BADDE";
  const title = name+" | "+specialty+(ar?" في ":" in ")+location+" | "+brand;
  const summary = ar ? name+" في "+location+" — "+specialty+". اطّلع على الخدمات وطرق التواصل عبر دليل أنا بدّي." :
    name+" in "+location+" — "+specialty+". Explore services and contact options on ANA BADDE.";
  const url = origin+route(p.id,lang);
  const schema = {"@context":"https://schema.org","@type":"WebPage",url,name:title,inLanguage:lang,description:summary,
    mainEntity:{"@type":"Service",name:name+" — "+specialty,serviceType:specialty,areaServed:location,url}};
  return `<!doctype html>
<html lang="${lang}" dir="${ar?"rtl":"ltr"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(summary)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ar" href="${origin+route(p.id,"ar")}">
<link rel="alternate" hreflang="en" href="${origin+route(p.id,"en")}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(summary)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${origin}/assets/app-512.png">
<link rel="stylesheet" href="/css/directory-page.css">
<script type="application/ld+json">${JSON.stringify(schema).replaceAll("<","\\u003c")}</script>
</head>
<body data-id="${p.id}">
<header><a href="/"><img src="/assets/app-192.png" width="48" height="48" alt="">${brand}</a>
<a lang="${other}" hreflang="${other}" href="${route(p.id,other)}">${ar?"English":"العربية"}</a></header>
<main>
<article>
<img id="logo" hidden alt="" width="124" height="124">
<small>${esc(category || specialty)}</small>
<h1 dir="auto">${esc(name)}</h1>
<p class="location">${esc(location)}</p>
<h2>${ar?"الاختصاص":"Specialty"}</h2>
<p>${esc(specialty)}</p>
<div id="actions"></div>
<a class="more" href="/provider.html?id=${p.id}">${ar?"كل التفاصيل وطرق التواصل":"Full profile and contact options"}</a>
<section hidden><h2>${ar?"الخدمات كما أضافها صاحب الصفحة":"Services as listed by the provider"}</h2><ul></ul></section>
</article>
<p hidden id="inactive">${ar?"هذه الصفحة غير متاحة حالياً.":"This listing is currently unavailable."}</p>
<a href="/">${ar?"ابحث عن خدمة أخرى":"Find another service"}</a>
</main>
<script type="module" src="/js/directory-page.js"></script>
<script type="module" src="/js/traffic.js"></script>
</body></html>\n`;
}
