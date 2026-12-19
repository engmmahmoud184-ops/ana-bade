/* Run from repo root with node tools/build-search-app.cjs.
   Use committed pages so unpublished website changes cannot leak into the app. */
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const source = path => execFileSync("git", ["show","HEAD:"+path], {encoding:"utf8"});
const write = (path,data) => fs.writeFileSync("app/"+path,data.trimEnd().replace(/[ \t]+$/gm,"")+"\n");
fs.mkdirSync("app",{recursive:true});
const pages = ["index","towns","categories","specialties","providers","provider","privacy","terms","disclaimer","contact"];
const removeActions = html => html.replace(/<a\b[^>]*href="(?:add-service|referral)\.html"[^>]*>[\s\S]*?<\/a>/g,"");
const report = "عند إرسال بلاغ، قد نجمع اسمك ووسيلة التواصل معك وتفاصيل البلاغ ورابط الصفحة المعنيّة.";
const storage = "نحفظ البيانات لدى مزوّدي خدمات سحابية ولا نبيع بياناتك الشخصية. يعرض الدليل معلومات التواصل العامة لمقدّمي الخدمات.";
const translations = {
  [report]:"When you send a report, we may collect your name, contact details, the report and the relevant page URL.",
  [storage]:"We store data with cloud providers and do not sell your personal data. The directory displays public contact information for providers."
};
for (const page of pages) {
  let html = removeActions(source(page+".html"))
    .replace(/<section class="freelancer-spotlight"[\s\S]*?<\/section>/g,"")
    .replace(/<section><h2>(رسوم التسجيل والمدة|الدفع والقبول|رقم الطلب والتحويل)<\/h2>[\s\S]*?<\/section>/g,"")
    .replace(/<link rel="manifest"[^>]+>/g,'<meta name="robots" content="noindex">')
    .replace(/(href="|src="|url\(")(assets|css|js)\//g,"$1/$2/")
    .replaceAll("/js/i18n.js?v=10.1.10","/app/i18n.js?v=1")
    .replaceAll("/js/smart-search.js?v=10.11","/app/smart-search.js?v=1");
  if (page==="privacy") html=html
    .replace(/(<h2>المعلومات التي نجمعها<\/h2><p>).*?<\/p>/,"$1"+report+"</p>")
    .replace(/(<h2>الحفظ والمشاركة<\/h2><p>).*?<\/p>/,"$1"+storage+"</p>")
    .replace("<li>مراجعة طلبات مقدمي الخدمات ونشر المقبول منها.</li>","");
  if (!html.includes("/app/i18n.js") || /add-service|referral\.html|whish|اشتراك|رمز الخصم|سجّل خدمتك/i.test(html)) throw Error(page);
  write(page+".html",html);
}
const ui = removeActions(source("js/i18n.js"))
  .replace(/<a class="footer-facebook"[\s\S]*?<\/a>/,"")
  .replace("<h2>لأصحاب الخدمات</h2>","")
  .replace("const translations = {","const translations = { ..."+JSON.stringify(translations)+",");
if(/add-service\.html|referral\.html/.test(ui)) throw Error("App navigation");
write("i18n.js",ui);
write("smart-search.js",source("js/smart-search.js")
  .replaceAll('from "./','from "/js/').replaceAll('import("./','import("/js/').replaceAll('fetch("./js/','fetch("/js/'));
