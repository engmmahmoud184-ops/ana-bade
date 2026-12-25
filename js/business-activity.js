const endpoint = "https://us-central1-anabade.cloudfunctions.net/recordBusinessActivity";
const enabled = !navigator.globalPrivacyControl && navigator.doNotTrack !== "1" &&
  new URLSearchParams(location.search).get("preview") !== "admin";
const seen = new Set(), recent = new Map(), pending = [];
let timer;
function flush() {
  clearTimeout(timer);
  while (pending.length) {
    const body = JSON.stringify(pending.splice(0,25));
    fetch(endpoint,{method:"POST",body,keepalive:true,credentials:"omit",referrerPolicy:"no-referrer"}).catch(()=>{});
  }
}
function count(id,key) {
  const token = id+":"+key, now = Date.now();
  if (now - (recent.get(token) || 0) < 1500) return;
  recent.set(token,now);
  pending.push([id,key]);
  if (key !== "impressions" || pending.length >= 25) flush();
  else if (pending.length === 1) timer = setTimeout(flush,350);
}
const visible = new Set();
function markVisible() {
  if (document.hidden) return flush();
  for (const card of visible) {
    visible.delete(card);
    observer.unobserve(card);
    const id = card.dataset.activityId;
    if (!card.isConnected || seen.has(id)) continue;
    seen.add(id);
    count(id,"impressions");
  }
}
const observer = enabled && typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(entries=>{
  for (const e of entries) {
    if (e.isIntersecting && e.intersectionRatio >= .25) visible.add(e.target);
    else visible.delete(e.target);
  }
  markVisible();
},{threshold:.25}) : null;
if (enabled) {
  document.addEventListener("visibilitychange",markVisible);
  window.addEventListener("pagehide",flush);
}
function contacts(root,id) {
  function clicked(e) {
    if (!e.isTrusted || (e.type === "auxclick" && e.button !== 1)) return;
    const a = e.target.closest("a.contact-button[href]");
    if (!a) return;
    for (const [cls,key] of [["whatsapp-button","whatsapp"],["call-button","calls"],["map-button","maps"]])
      if (a.classList.contains(cls)) return count(id,key);
  }
  root.addEventListener("click",clicked,true);
  root.addEventListener("auxclick",clicked,true);
}
export function trackCard(card,id) {
  if (!enabled) return;
  contacts(card,id);
  card.dataset.activityId = id;
  observer?.observe(card);
}
export function trackProfile(id) {
  if (!enabled) return;
  contacts(document,id);
  const opened = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange",opened);
    count(id,"profiles");
  };
  if (document.hidden) document.addEventListener("visibilitychange",opened);
  else opened();
}
