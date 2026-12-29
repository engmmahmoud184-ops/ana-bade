import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build, save } from "./sitemap.mjs";

const labels = {
  towns:new Map([["v",{nameAr:"الصويري",nameEn:"Al Souwairi"}]]),
  specialties:new Map([["s",{nameAr:"أستاذ عربي",nameEn:"Arabic Teacher"}]]),
  regions:new Map(), categories:new Map()
};
function row(name,active=true,expiry) {
  return {document:{name:"providers/Ab1",fields:{
    name:{stringValue:name},isActive:{booleanValue:active},townId:{stringValue:"v"},
    specialtyIds:{arrayValue:{values:[{stringValue:"s"}]}},
    ...(expiry && {listingExpiresAt:{timestampValue:expiry}})
  }}};
}
test("localized HTML, safe markup, reciprocal links and structured data",()=>{
  const name = "A&B </script><script>alert(1)</script>";
  const pages = build([row(name)],labels);
  assert.equal(pages.size,2);
  for (const [path,html] of pages) {
    assert.match(html,path.includes("/ar/")?/أستاذ عربي في الصويري/:/Arabic Teacher in Al Souwairi/);
    assert.ok(!html.includes(name));
    const schema = JSON.parse(html.split('application/ld+json">')[1].split("</script>")[0]);
    assert.ok(schema.url.endsWith(path));
    assert.equal(schema.mainEntity.name.split(" — ")[0],name);
    for (const link of pages.keys()) assert.ok(html.includes('href="https://anabadde.com'+link+'"'));
  }
});
test("approval, edits, expiry, renewal and deactivation",t=>{
  const dir=mkdtempSync(join(tmpdir(),"directory-test-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const folder=pathToFileURL(dir+"/");
  const page=new URL("business/ar/p-Ab1.html",folder);
  const map=new URL("sitemap.xml",folder);
  const run=r=>save(build([r],labels,Date.parse("2027-01-01")),folder);
  run(row("First"));
  assert.ok(existsSync(page));
  run(row("Changed"));
  assert.match(readFileSync(page,"utf8"),/Changed/);
  run(row("Changed",true,"2027-01-01T00:00:00Z"));
  assert.ok(!existsSync(page));
  assert.ok(!readFileSync(map,"utf8").includes("Ab1"));
  run(row("Changed",true,"2029-01-01T00:00:00Z"));
  assert.ok(existsSync(page));
  assert.throws(()=>run({error:"failed"}));
  assert.ok(existsSync(page));
  run(row("Changed",false));
  assert.ok(!existsSync(page));
  assert.ok(!existsSync(new URL("business/en/p-Ab1.html",folder)));
});
