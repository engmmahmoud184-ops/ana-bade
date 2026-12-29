import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isProviderVisible } from "../js/listing-term.js";
import { render, route } from "./directory-page.mjs";

const root = new URL("../",import.meta.url);
const api = "https://firestore.googleapis.com/v1/projects/anabade/databases/(default)/documents";
function decode(value) {
  if (value.mapValue) return fields(value.mapValue.fields);
  if (value.arrayValue) return (value.arrayValue.values || []).map(decode);
  if ("integerValue" in value) return Number(value.integerValue);
  return Object.values(value)[0];
}
function fields(data) {
  return Object.fromEntries(Object.entries(data).map(([key,value]) => [key,decode(value)]));
}
async function read(path, options) {
  const response = await fetch(api+path,{...options,signal:AbortSignal.timeout(45000)});
  if (!response.ok) throw Error(path+" HTTP "+response.status);
  return response.json();
}
async function lookup(collection) {
  const doc = await read("/searchIndex/"+collection);
  const rows = fields(doc.fields).rows;
  if (!rows?.length) throw Error("Missing "+collection);
  return new Map(rows.map(row=>[row.id,row]));
}
export function build(rows, labels, now=Date.now()) {
  if (!Array.isArray(rows) || !rows.length) throw Error("Invalid query result");
  const pages = new Map();
  for (const row of rows) {
    if (!row.document && row.readTime && !row.error) continue;
    const id = row.document.name.split("/").pop();
    const p = fields(row.document.fields);
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || typeof p.isActive !== "boolean") throw Error("Invalid provider");
    if (p.listingExpiresAt != null && !Number.isFinite(new Date(p.listingExpiresAt).getTime())) throw Error("Invalid expiry");
    if (!isProviderVisible(p,now)) continue;
    if (!p.name?.trim()) throw Error("Missing name for "+id);
    for (const lang of ["ar","en"]) pages.set(route(id,lang), render({...p,id},labels,lang));
  }
  return pages;
}
export function save(pages, folder=root) {
  const paths = ["/","/jobs/","/contact.html","/add-service.html","/privacy.html","/terms.html","/disclaimer.html",...Array.from(pages.keys()).sort()];
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...paths.map(path => "  <url><loc>https://anabadde.com"+path+"</loc></url>"),"</urlset>",""].join("\n");
  if (paths.length > 50000 || Buffer.byteLength(xml)>52428800) throw Error("Split sitemap first");
  for (const lang of ["ar","en"]) {
    const dir = new URL("business/"+lang+"/",folder);
    mkdirSync(dir,{recursive:true});
    for (const file of readdirSync(dir)) {
      if (/^p-[a-zA-Z0-9_-]+\.html$/.test(file) && !pages.has("/business/"+lang+"/"+file)) unlinkSync(new URL(file,dir));
    }
  }
  for (const [path,html] of pages) writeFileSync(new URL(path.slice(1),folder),html);
  writeFileSync(new URL("sitemap.xml",folder),xml);
  console.log(pages.size/2,"active profiles,",paths.length,"URLs");
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const structuredQuery = {
    from:[{collectionId:"providers"}],
    select:{fields:["name","isActive","listingExpiresAt","townId","regionId","categoryId","specialtyIds"].map(fieldPath=>({fieldPath}))},
    where:{fieldFilter:{field:{fieldPath:"isActive"},op:"EQUAL",value:{booleanValue:true}}}
  };
  const [rows,towns,regions,categories,specialties] = await Promise.all([
    read(":runQuery",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({structuredQuery})}),
    ...["towns","regions","categories","specialties"].map(lookup)
  ]);
  save(build(rows,{towns,regions,categories,specialties}));
}
