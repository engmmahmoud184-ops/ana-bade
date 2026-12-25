const test = require("node:test");
const assert = require("node:assert/strict");
const {parseBatch,record,report} = require("../business-activity");
const now = Date.parse("2026-12-25T22:30Z");
test("only known metrics and valid batches; inactive and expired profiles excluded",async()=>{
  for(const bad of ["[]","null","not json",'[["a/b","maps"]]','[["a","cost"]]',JSON.stringify(Array(26).fill(["a","maps"]))])
    assert.equal(parseBatch(bad),null);
  const rows=parseBatch('[["A","maps"],["A","maps"],["A","profiles"],["B","calls"],["C","calls"]]');
  assert.equal(rows.get("A").size,2);
  const writes=[];
  const db={collection:()=>({doc:id=>id}),getAll:()=>["A","B","C"].map(id=>({id,data:()=>({isActive:id!=="B",listingExpiresAt:id==="C"?{toMillis:()=>now}:null})})),
    batch:()=>({set:(id,data)=>writes.push([id,data]),commit:async()=>{}})};
  await record(db,rows,now);
  assert.equal(writes.length,1);
  assert.equal(writes[0][0],"2026-12-26_A");
  assert.deepEqual(Object.keys(writes[0][1]).sort(),["day","maps","profiles","providerId"]);
});
test("admin-only, Beirut dates, zero rows and totals",async()=>{
  const data={providers:[{id:"A",name:"Alpha",townId:"T"},{id:"B",name:"Beta"}],towns:[{id:"T",nameAr:"المرج"}],
    businessDays:[{day:"2026-12-25",providerId:"A",profiles:2},{day:"2026-12-26",providerId:"A",profiles:1,calls:2}]};
  const db={collection:key=>{
    let rows=data[key];
    return {doc:uid=>({get:async()=>({data:()=>({isActive:uid==="admin"})})}),select(){return this},where(k,op,value){rows=rows.filter(r=>op===">="?r[k]>=value:r[k]<=value);return this},orderBy(){return this},limit(){rows=rows.slice(0,1);return this},get:async()=>({docs:rows.map(r=>({id:r.id,data:()=>r}))})};
  }};
  const read=(uid,days)=>report(db,{auth:{uid},data:{days}},now);
  await assert.rejects(read("member",1),{code:"permission-denied"});
  await assert.rejects(read("admin",-1),{code:"invalid-argument"});
  assert.equal((await read("admin",1)).rows[0].profiles,1);
  const r=await read("admin",7);
  assert.equal(r.rows[0].profiles,3);
  assert.equal(r.rows[0].town,"المرج");
  assert.equal(r.rows[1].calls,0);
});
