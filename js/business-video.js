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

export function businessVideo(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 500 || /[\s\\]/.test(raw.trim())) return null;
  try {
    const video = parse(raw.trim());
    if (!video.src || video.original.length > 500) return null;
    return video;
  } catch { return null; }
}

export function renderBusinessVideo(raw, en) {
  const video = businessVideo(raw);
  const main = document.querySelector(".profile-main");
  if (!main || !video) return;
  const block = document.createElement("section");
  block.className = "profile-section business-video";
  block.style.minWidth = "0";
  const title = document.createElement("h2");
  title.textContent = en ? "Watch our work" : "شاهد أعمالنا";
  const player = document.createElement("div");
  const play = document.createElement("button");
  play.type = "button";
  play.className = "primary-button";
  play.style.cssText = "width:100%;min-height:58px;display:flex;justify-content:center;align-items:center;gap:10px";
  play.textContent = (en ? "▶  Play video · " : "▶  شغّل الفيديو · ") + video.name;
  const original = document.createElement("a");
  original.href = video.original;
  original.target = "_blank";
  original.rel = "noopener noreferrer";
  original.textContent = (en ? "Open on " : "فتح على ") + video.name + " ↗";
  original.style.cssText = "display:inline-block;margin-top:10px;color:#09623f;font-weight:700;text-decoration:underline";
  play.onclick = () => {
    const frame = document.createElement("iframe");
    frame.title = title.textContent+" · "+video.name;
    frame.allow = "fullscreen; picture-in-picture; encrypted-media";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    frame.style.cssText = "display:block;margin:auto;width:100%;border:0;border-radius:14px;background:#121a17;min-height:202px;"+
      (video.name === "Instagram" ? "height:min(75vh,750px);max-width:460px" :
       video.tall ? "aspect-ratio:9/16;max-width:min(42vh,400px)" : "aspect-ratio:16/9");
    frame.src = video.src;
    const close = document.createElement("button");
    close.className = "plain-button";
    close.style.marginTop = "8px";
    close.type = "button";
    close.textContent = en ? "Close video" : "إغلاق الفيديو";
    close.onclick = () => {player.replaceChildren(play);play.focus({preventScroll:true});};
    player.replaceChildren(frame,close);
  };
  player.append(play);
  block.append(title,player,original);
  main.prepend(block);
}
