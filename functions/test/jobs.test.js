const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {application,manageJobs,applyForJob}=require("../jobs");
const data={name:"Test Applicant",birth:"١٩٩٨",education:"Secondary",area:"Al Marj",phone:"03 123 456",note:""};
test("normalize phone, year and whitelist recruitment fields",()=>{
  for(const phone of ["03 123 456","٠٣١٢٣٤٥٦","00961 3 123 456","+961 03 123456"]){
    const row=application({...data,phone,status:"accepted",other:"private"});
    assert.equal(row.phone,"+9613123456");
    assert.equal(row.birth,"1998");
    assert.ok(!("status" in row || "other" in row));
  }
  assert.equal(application({...data,phone:"71 123 456"}).phone,"+96171123456");
});
test("reject invalid input before any database operation",async()=>{
  for(const change of [{birth:"3000"},{phone:"abc"},{area:" "},{name:""},{education:""},{note:"x".repeat(501)}])
    assert.throws(()=>application({...data,...change}),{code:"invalid-argument"});
  await assert.rejects(applyForJob.run({data}),{code:"invalid-argument"});
});
test("anonymous calls cannot list or change applications",async()=>{
  for(const action of ["list","status"])
    await assert.rejects(manageJobs.run({data:{action}}),{code:"permission-denied"});
});
test("public page only requests six fields",()=>{
 const html=fs.readFileSync(__dirname+"/../../jobs/index.html","utf8");
 assert.deepEqual([...html.matchAll(/<(?:input|textarea)[^>]*name="([^"]+)"/g)].map(m=>m[1]).sort(),Object.keys(data).sort());
 assert.doesNotMatch(html,/عمول|تجديد|commission|renewal/i);
});
