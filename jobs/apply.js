const form=document.querySelector("#apply");
const submit=form.querySelector("button");
const error=document.querySelector("#error");
const language=document.querySelector("#language");
const texts=[...document.querySelectorAll("[data-en]")];
for(const node of texts) node.dataset.ar=node.textContent;
function prefersEnglish(){try{return localStorage.getItem("anaBadeLanguage")==="en"}catch{return false}}
let en=new URLSearchParams(location.search).get("lang")==="en" ||
  (!location.search.includes("lang=") && prefersEnglish());
function render(){
  const lang=en?"en":"ar";
  document.documentElement.lang=lang;
  document.documentElement.dir=en?"ltr":"rtl";
  language.textContent=en?"العربية":"English";
  document.title=en?"Sales jobs in Lebanon | ANA BADDE":"فرص عمل في المبيعات بكل لبنان | أنا بدّي";
  for(const node of texts) node.textContent=node.dataset[lang];
  const copy=en?"Know your local shops and tradespeople? Help them get discovered on ANA BADDE. Join our sales team anywhere in Lebanon. Apply for free:":"بتعرف أصحاب المهن والمحال بمنطقتك؟ ساعد الناس تلاقي شغلهم على دليل أنا بدّي 🇱🇧\nعم نضمّ مندوبين ومندوبات مبيعات من كل مناطق لبنان. التقديم مجّاني، قدّم طلبك هون 👇";
  for(const link of document.querySelectorAll(".share"))link.href="https://wa.me/?text="+encodeURIComponent(copy+"\nhttps://anabadde.com/jobs/?utm_source=whatsapp&lang="+lang);
}
language.onclick=()=>{en=!en;render()};
render();
const tag=new URLSearchParams(location.search).get("utm_source");
const host=document.referrer?new URL(document.referrer).hostname:"";
const source=({ig:"instagram",fb:"facebook",wa:"whatsapp"})[tag]||tag||
  (host===location.hostname?"website":host.match(/(?:^|\.)(instagram|facebook)\.com$/)?.[1]||"direct");
let id;
form.oninput=()=>{error.textContent="";id=null};
form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  const data=Object.fromEntries(new FormData(form));
  const digits=v=>v.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16));
  const year=digits(data.birth);
  if(!/^\d{4}$/.test(year)||+year<1900||+year>new Date().getFullYear()){
    error.textContent=en?"Check your birth year.":"تأكّد من سنة الميلاد.";return;
  }
  const number=digits(data.phone).replace(/[\s().-]/g,"");
  if(!/^(?:(?:\+|00)?9610?[1-9]\d{6,7}|0?[1-9]\d{6,7}|(?:\+|00)[1-9]\d{7,14})$/.test(number)){
    error.textContent=en?"Check your phone number.":"تأكّد من رقم الهاتف.";return;
  }
  error.textContent="";
  submit.disabled=true;
  language.disabled=true;
  submit.textContent=en?"Sending…":"عم نرسل طلبك…";
  const inputs=form.querySelectorAll("input,textarea");
  inputs.forEach(i=>i.readOnly=true);
  try{
    id??=crypto.randomUUID().replaceAll("-","");
    const {call}=await import("./api.js");
    await call("applyForJob",{...data,id,source});
    form.reset();
    form.hidden=true;
    const thanks=document.querySelector("#success");
    thanks.hidden=false;
    thanks.focus();
  }catch(e){
    error.textContent=e.code==="functions/invalid-argument"?
      (en?"Check the required fields.":"راجع الحقول المطلوبة ورقم الهاتف."):
      (en?"We couldn't confirm receipt. Please retry shortly.":"تعذّر تأكيد استلام الطلب. جرّب مجدداً بعد قليل.");
  }finally{
    inputs.forEach(i=>i.readOnly=false);
    submit.disabled=false;language.disabled=false;render();
  }
};
submit.disabled=false;
