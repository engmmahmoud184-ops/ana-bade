import { writeFileSync } from "node:fs";
import { isProviderVisible } from "../js/listing-term.js";

const url = "https://firestore.googleapis.com/v1/projects/anabade/databases/(default)/documents:runQuery";
const structuredQuery = {
  from: [{collectionId:"providers"}],
  select: {fields:["isActive","listingExpiresAt"].map(fieldPath => ({fieldPath}))},
  where: {fieldFilter:{field:{fieldPath:"isActive"}, op:"EQUAL", value:{booleanValue:true}}}
};
const response = await fetch(url, {
  method:"POST", headers:{"Content-Type":"application/json"},
  body:JSON.stringify({structuredQuery}), signal:AbortSignal.timeout(45000)
});
if (!response.ok) throw Error("Firestore HTTP " + response.status);
const rows = await response.json();
if (!Array.isArray(rows) || !rows.length) throw Error("Invalid query result");
const paths = ["/","/contact.html","/add-service.html","/privacy.html","/terms.html","/disclaimer.html"];
const profiles = new Set();
const now = Date.now();
for (const row of rows) {
  if (!row.document && row.readTime && !row.error) continue;
  const {name, fields} = row.document;
  const id = name.split("/").pop();
  const expiry = fields.listingExpiresAt;
  if (!id || !fields.isActive) throw Error("Incomplete provider");
  const listingExpiresAt = expiry?.timestampValue ?? expiry?.stringValue ?? (expiry?.integerValue ? Number(expiry.integerValue) : null);
  if (expiry && !("nullValue" in expiry) && (listingExpiresAt == null || !Number.isFinite(new Date(listingExpiresAt).getTime()))) throw Error("Invalid expiry");
  if (isProviderVisible({isActive:fields.isActive.booleanValue, listingExpiresAt}, now))
    profiles.add("/provider.html?id=" + encodeURIComponent(id));
}
paths.push(...[...profiles].sort());
const xml = ['<?xml version="1.0" encoding="UTF-8"?>','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...paths.map(path => "  <url><loc>https://anabadde.com"+path+"</loc></url>"),"</urlset>",""].join("\n");
if (paths.length > 50000 || Buffer.byteLength(xml)>52428800) throw Error("Split sitemap first");
writeFileSync(new URL("../sitemap.xml",import.meta.url),xml);
console.log(profiles.size,"active profiles,",paths.length,"URLs");
