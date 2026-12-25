const test = require("node:test");
const assert = require("node:assert/strict");
const {readTeam} = require("../team-customers");

test("direct active team access, limited fields and revocation", async () => {
  const accounts = {
    L:{isActive:true, referralCode:"L"},
    M:{isActive:true, referralCode:"M",leaderUid:"L"},
    X:{isActive:true, referralCode:"X",leaderUid:"B"}
  };
  const data = {referralAccounts:accounts,providerRequests:{
    p:{name:"Pending",status:"pending",referralCode:"M",phone:"123",notes:"private",feeUsd:10},
    a:{name:"Approved",status:"approved",referralCode:"M"},
    r:{status:"rejected",referralCode:"M"},
    x:{status:"pending",referralCode:"X"}
  }};
  const db = {
    runTransaction:fn=>fn({get:async ref=>ref}),
    collection:key=>({
      doc:id=>({id,data:()=>data[key][id]}),
      where:(field,op,value)=>{
        const docs=Object.entries(data[key]).filter(([,v])=>v[field]===value).map(([id,v])=>({id,data:()=>v}));
        return {docs,size:docs.length,limit(){return this;}};
      }
    })
  };
  const read=(uid,memberId,requestId)=>readTeam(db,{auth:{uid},data:{memberId,requestId}});
  const deny=(...args)=>assert.rejects(read(...args),{code:"permission-denied"});
  await assert.rejects(read(null),{code:"unauthenticated"});
  assert.deepEqual((await read("L")).map(x=>x.id),["M"]);
  assert.deepEqual((await read("L","M")).map(x=>x.id),["p","a"]);
  const p=await read("L","M","p");
  assert.equal(p.phone,"123");
  assert.ok(!("notes" in p || "feeUsd" in p));
  assert.equal((await read("L","M","a")).name,"Approved");
  await deny("M");
  await deny("L","X");
  await deny("L","M","x");
  await deny("L","M","r");
  accounts.X.referralCode="M";
  await deny("L","M","p");
  accounts.X.referralCode="X";
  accounts.M.isActive=false;
  await deny("L","M");
  accounts.M.isActive=true;
  accounts.M.leaderUid="B";
  await deny("L","M","p");
  accounts.L.isActive=false;
  await deny("L");
});
