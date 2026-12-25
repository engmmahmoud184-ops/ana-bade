"use strict";
const $=id=>document.getElementById(id);
const form=document.querySelector("form");
let en=false,current=null;
const t=(ar,english)=>en?english:ar;
function parse(raw){
  const url=new URL(/^https?:\/\//i.test(raw)?raw:"https://"+raw);
  if(url.username||url.password||url.port||!["http:","https:"].includes(url.protocol)) throw Error();
  url.protocol="https:";
  const host=url.hostname.replace(/^(www|m|mobile|music)\./,"");
  const path=url.pathname;
  const original=url.href;
  if(["youtube.com","youtu.be","youtube-nocookie.com"].includes(host)){
    const id=host==="youtu.be"?path.split("/")[1]:path==="/watch"?url.searchParams.get("v"):path.match(/^\/(?:shorts|live|embed)\/([^/]+)/)?.[1];
    if(!/^[\w-]{11}$/.test(id||""))throw Error();
    return {name:"YouTube",original,src:"https://www.youtube-nocookie.com/embed/"+id+"?playsinline=1",tall:path.startsWith("/shorts/")};
  }
  if(host==="instagram.com"){
    const m=path.match(/^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)\/?$/);
    if(m)return {name:"Instagram",original,src:"https://www.instagram.com/"+(m[1]==="reels"?"reel":m[1])+"/"+m[2]+"/embed/",tall:true};
    if(path.startsWith("/share/"))return {name:"Instagram",original};
  }
  if(["tiktok.com","vm.tiktok.com","vt.tiktok.com"].includes(host)){
    const id=path.match(/^\/(?:@[^/]+\/video|player\/v1|embed\/v2)\/(\d+)\/?$/)?.[1];
    if(id)return {name:"TikTok",original,src:"https://www.tiktok.com/player/v1/"+id+"?autoplay=0",tall:true};
    if(host!=="tiktok.com"||path.startsWith("/t/"))return {name:"TikTok",original};
  }
  if(["facebook.com","fb.watch","fb.com"].includes(host)){
    if(host==="fb.watch"||path.startsWith("/share/"))return {name:"Facebook",original};
    const id=path.match(/^\/(?:reel|(?:[^/]+\/)?videos(?:\/[^/]+)?)\/(\d+)\/?$/)?.[1] || (/^\/(watch\/?|video\.php)$/.test(path)&&url.searchParams.get("v"));
    if(!/^\d+$/.test(id||""))throw Error();
    const tall=path.startsWith("/reel/");
    const video="https://www.facebook.com/"+(tall?"reel/"+id+"/":"watch/?v="+id);
    return {name:"Facebook",original,tall,src:"https://www.facebook.com/plugins/video.php?show_text=false&autoplay=false&href="+encodeURIComponent(video)};
  }
  throw Error();
}
function translate(){
  document.documentElement.lang=en?"en":"ar";
  document.documentElement.dir=en?"ltr":"rtl";
  $("lang").textContent=t("English","العربية");
  document.querySelectorAll("[data-ar]").forEach(el=>el.textContent=en?el.dataset.en:el.dataset.ar);
  if(current){
    $("original").textContent=t("فتح على ","Open on ")+current.name+" ↗";
    $("help").textContent=current.src?t("اضغط تشغيل داخل الفيديو. إذا ما اشتغل، افتحه على المنصّة وتأكد إنّه عام ومسموح عرضه بمواقع تانية.","Press play in the player. If unavailable, open the original and check that it is public and allows embedding."):t("هيدا رابط مشاركة مختصر. افتحه بالمتصفّح وانسخ رابط الفيديو الكامل من شريط العنوان بعد التحويل، وجرّبه هون.","This is a short share link. Open it in a browser and paste the full address after the redirect.");
  }
}
function clearPreview(){
  current=null;
  $("screen").replaceChildren();
  $("preview").hidden=true;
  $("original").removeAttribute("href");
  $("msg").textContent="";
}
function resize(){$("screen").className=current.name==="Instagram"?"instagram":$("shape").value;}
function load(){
  const frame=document.createElement("iframe");
  frame.title=current.name+" video";
  frame.allow="fullscreen; picture-in-picture; encrypted-media";
  frame.allowFullscreen=true;
  frame.referrerPolicy="strict-origin-when-cross-origin";
  frame.src=current.src;
  $("screen").replaceChildren(frame);
}
form.onsubmit=e=>{
  e.preventDefault();
  clearPreview();
  try{current=parse($("url").value.trim());}
  catch{$("msg").textContent=t("تأكّد من رابط الفيديو. استعمل رابط الفيديو نفسه من إحدى المنصّات الأربع، مش رابط الحساب.","Enter a direct video link from one of the four platforms, not a profile link.");return;}
  $("name").textContent=current.name;
  $("original").href=current.original;
  $("shape").value=current.tall?"tall":"wide";
  $("shape").hidden=!current.src||current.name==="Instagram";
  $("screen").hidden=$("retry").hidden=!current.src;
  $("preview").hidden=false;
  translate();
  resize();
  if(current.src)load();
  $("url").blur();
  $("preview").scrollIntoView({block:"nearest"});
};
$("shape").onchange=resize;
$("retry").onclick=load;
$("url").oninput=clearPreview;
form.onreset=()=>{clearPreview();$("url").focus();};
$("lang").onclick=()=>{en=!en;$("msg").textContent="";translate();};
translate();
