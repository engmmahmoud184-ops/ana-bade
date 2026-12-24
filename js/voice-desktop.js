const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const toggle = document.querySelector("#voice-toggle");
const label = document.querySelector("#voice-label");
const result = document.querySelector("#voice-result");
const status = document.querySelector("#voice-status");
const transcript = document.querySelector("#voice-transcript");
const english = window.AnaBadeI18n?.language() === "en";
const text = (ar, en) => english ? en : ar;
const idle = text("احكي شو بدّك", "Try voice search");
let active = null;

const hint = document.querySelector("#voice-hint");
const next = document.querySelector("#voice-next");
const arabic = document.querySelector("#voice-arabic");
const cancel = document.querySelector("#voice-cancel");
const type = document.querySelector("#voice-type");
let missing = "";
let known = "";
let timer;
const ua = navigator.userAgent;
const androidChrome = /Android/i.test(ua) && /Chrome\/\d+/.test(ua) &&
  !/;\s*wv\b|Version\/4\.0|SamsungBrowser|EdgA|OPR\/|FBAN|FBAV|Instagram|Android.*GSA\//i.test(ua);
const AudioEngine = window.AudioContext || window.webkitAudioContext;
const iphoneSafari = /iPhone/i.test(ua) && /Version\/\S+.*Mobile\/\S+ Safari\/\S+$/i.test(ua)
  && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|DuckDuckGo/i.test(ua);
let audioContext;
let deadline;
function releaseAudio() {
  clearTimeout(deadline);
  const ctx = audioContext;
  audioContext = null;
  if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
}
const question = () => missing === "location" ? text("بأي بلدة أو منطقة؟", "Which town or region?")
  : missing === "service" ? text("شو الخدمة اللي بدّك ياها؟", "What service do you need?")
  : text("قل مثلاً «بدي طبيب أسنان بالمرج»", "Try “I need a dentist in Al Marj”");

function releaseSession() {
  const session = active;
  active = null;
  if (session) {
    session.onstart = session.onspeechstart = session.onresult = session.onerror = session.onend = null;
    try { session.abort(); } catch { try { session.stop(); } catch {} }
  }
  releaseAudio();
}

function closeVoice() {
  releaseSession();
  clearTimeout(timer);
  document.dispatchEvent(new Event("voice-cancel"));
  if (result.open) result.close();
}

function offerManualSearch() {
  releaseSession();
  result.dataset.state = "manual";
  status.textContent = text("تعذّر الاستماع", "Voice search unavailable");
  transcript.textContent = known;
  hint.textContent = missing === "location"
    ? text("كمّل البحث على الصفحة الرئيسية واختار البلدة أو المنطقة.", "Choose the town or region on the home page.")
    : missing === "service"
      ? text("كمّل البحث على الصفحة الرئيسية واختار الخدمة.", "Choose the service on the home page.")
      : text("استخدم البحث بالصفحة الرئيسية. اكتب الخدمة واختار البلدة أو المنطقة.", "Use the search on the home page. Enter a service and choose a town or region.");
  next.hidden = arabic.hidden = true;
  type.hidden = false;
  type.focus();
}

function promptUser(message) {
  releaseAudio();
  active = null;
  result.dataset.state = "prompt";
  status.textContent = message;
  hint.textContent = message === question() ? "" : question();
  next.textContent = missing === "location" ? text("احكي اسم البلدة", "Say the location")
    : missing === "service" ? text("احكي اسم الخدمة", "Say the service") : text("جرّب من جديد", "Try again");
  next.hidden = type.hidden = false;
  arabic.hidden = !english || missing !== "location";
  next.focus();
}

function respond(field, summary, submit) {
  if (!result.open) return;
  clearTimeout(timer);
  missing = field;
  known = field ? summary : "";
  transcript.textContent = summary;
  if (!submit) {
    promptUser(field ? question() : text("ما قدرنا نحدّد طلبك", "We couldn't match your request"));
    return;
  }
  result.dataset.state = "success";
  status.textContent = text("عم نفتح النتائج…", "Opening results…");
  hint.textContent = "";
  timer = setTimeout(() => {
    closeVoice();
    submit();
  }, 650);
}

async function startListening(arabicPlace = false) {
  if (active || audioContext) return;
  arabic.hidden = next.hidden = type.hidden = true;
  result.dataset.state = "starting";
  transcript.textContent = known;
  hint.textContent = arabicPlace ? "قل اسم البلدة أو المنطقة بالعربي" : question();
  status.textContent = text("عم نجهّز الميكروفون…", "Starting microphone…");
  if (!result.open) result.showModal();
  cancel.focus();
  if (iphoneSafari) {
    let ctx;
    try {
      ctx = new AudioEngine();
      audioContext = ctx;
      deadline = setTimeout(() => offerManualSearch(), 5000);
      await ctx.resume();
      if (ctx !== audioContext) return;
      clearTimeout(deadline);
    } catch {
      if (!ctx || ctx === audioContext) offerManualSearch();
      return;
    }
  }
  try {
    const session = new Recognition();
    let finalText = "";
    active = session;
    session.lang = english && !arabicPlace ? "en-US" : "ar-LB";
    session.continuous = false;
    session.interimResults = true;
    function armTimeout(ms) {
      clearTimeout(deadline);
      deadline = setTimeout(() => {
        if (active !== session) return;
        finishListening();
      }, ms);
    }
    session.onstart = () => {
      if (active !== session) return;
      armTimeout(iphoneSafari || androidChrome ? 6500 : 12000);
      if (iphoneSafari) {
        status.textContent = text("تفضّل، احكي طلبك", "Go ahead, say your request");
        return;
      }
      result.dataset.state = "listening";
      status.textContent = text("عم بسمعك…", "Listening…");
    };
    session.onspeechstart = () => {
      if (active !== session || finalText) return;
      armTimeout(10000);
      result.dataset.state = "listening";
      status.textContent = text("عم بسمعك…", "Listening…");
    };
    session.onresult = event => {
      if (active !== session) return;
      const entries = Array.from(event.results);
      const heard = entries.map(entry => entry[0].transcript.trim()).join(" ").trim();
      transcript.textContent = [known, heard].filter(Boolean).join(" · ");
      finalText = entries.every(entry => entry.isFinal) ? heard : "";
      if (finalText) {
        // The transcript is complete. Do not wait for the browser to release the mic.
        finishListening();
      } else if (heard) armTimeout(4500);
    };
    session.onerror = () => {
      if (active === session) offerManualSearch();
    };
    function finishListening() {
      if (active !== session) return;
      releaseSession();
      if (!finalText) return offerManualSearch();
      result.dataset.state = "processing";
      status.textContent = text("عم نحدّد طلبك…", "Matching your request…");
      timer = setTimeout(() => {
        document.dispatchEvent(new Event("voice-cancel"));
        promptUser(text("ما قدرنا نكمّل البحث. جرّب من جديد أو كمّل بالكتابة.", "Search timed out. Try again or continue typing."));
      }, 8000);
      document.dispatchEvent(new CustomEvent("voice-query", { detail:{text:finalText, missing, respond} }));
    }
    session.onend = finishListening;
    armTimeout(15000);
    session.start();
  } catch (error) {
    offerManualSearch();
  }
}

const mobileDevice = navigator.userAgentData?.mobile ||
  /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if ((!mobileDevice || androidChrome || (iphoneSafari && AudioEngine)) && Recognition && window.isSecureContext && result.showModal) {
  toggle.hidden = false;
  label.textContent = idle;
  cancel.textContent = text("إلغاء", "Cancel");
  type.textContent = text("كمّل بالكتابة", "Type instead");
  toggle.addEventListener("click", () => {
    missing = known = "";
    startListening();
  });
  next.addEventListener("click", () => startListening());
  arabic.addEventListener("click", () => startListening(true));
  cancel.addEventListener("click", closeVoice);
  type.addEventListener("click", () => {
    closeVoice();
    document.querySelector(missing === "location" ? "#location-search" : "#service-search").focus();
  });
  result.addEventListener("cancel", event => { event.preventDefault(); closeVoice(); });
  document.querySelector("#smart-search-form")?.addEventListener("submit", closeVoice, true);
  window.addEventListener("pagehide", closeVoice);
  window.addEventListener("pageshow", event => { if (event.persisted) closeVoice(); });
}
