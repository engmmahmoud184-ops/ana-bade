import { app } from "./firebase.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js";

function source() {
  const campaign = new URLSearchParams(location.search).get("utm_source")?.toLowerCase();
  const host = document.referrer && new URL(document.referrer).hostname;
  if (campaign) return ({fb:"facebook",ig:"instagram",facebook:"facebook",instagram:"instagram",google:"google"})[campaign] || "other";
  if (!host || host === location.hostname) return "direct";
  if (/(^|\.)instagram\.com$/.test(host)) return "instagram";
  if (/(^|\.)(facebook\.com|fb\.me)$/.test(host)) return "facebook";
  if (/(^|\.)google\.(com|[a-z]{2}|com?\.[a-z]{2})$/.test(host)) return "google";
  return "other";
}

async function track() {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
  let id = localStorage.getItem("ab-traffic");
  if (!/^[a-f0-9]{32}$/.test(id)) {
    id = crypto.randomUUID().replaceAll("-", "");
    localStorage.setItem("ab-traffic",id);
  }
  await httpsCallable(getFunctions(app),"recordVisit")({id,source:source()});
}
track().catch(()=>{});
