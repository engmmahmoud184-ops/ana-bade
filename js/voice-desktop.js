const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const toggle = document.querySelector("#voice-toggle");
const label = document.querySelector("#voice-label");
const result = document.querySelector("#voice-result");
const status = document.querySelector("#voice-status");
const transcript = document.querySelector("#voice-transcript");
const english = window.AnaBadeI18n?.language() === "en";
const text = (ar, en) => english ? en : ar;
const idle = text("احكي شو بدّك", "Try voice search");
const retry = text("ما سمعنا كلام واضح. جرّب مرّة تانية.", "No clear speech detected. Try again.");
const denied = text("اسمح بالميكروفون من إعدادات الموقع أو اكتب طلبك.", "Allow microphone access in site settings or type your request.");
const errors = {
  "not-allowed": denied,
  "service-not-allowed": text("التعرّف الصوتي غير متاح بهالمتصفح. جرّب الكتابة.", "Speech recognition unavailable. Try typing."),
  "audio-capture": text("تعذّر تشغيل الميكروفون. تأكّد إنّه متّصل ومتاح.", "Check that your microphone is connected and available."),
  "no-speech": retry,
  network: text("تعذّر الاتصال بخدمة الصوت. جرّب مجدداً.", "Speech service unavailable. Try again."),
  "language-not-supported": text("لغة الصوت غير مدعومة على هالجهاز.", "This device does not support the selected speech language.")
};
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

function closeVoice() {
  releaseAudio();
  clearTimeout(timer);
  document.dispatchEvent(new Event("voice-cancel"));
  const session = active;
  active = null;
  result.close();
  session?.abort();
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
      deadline = setTimeout(() => promptUser(retry), 5000);
      await ctx.resume();
      if (ctx !== audioContext) return;
      clearTimeout(deadline);
    } catch {
      if (!ctx || ctx === audioContext) promptUser(retry);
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
      if (!iphoneSafari && !androidChrome) return;
      clearTimeout(deadline);
      deadline = setTimeout(() => {
        if (active !== session) return;
        session.onend();
        try { session.abort(); } catch {}
      }, ms);
    }
    session.onstart = () => {
      if (active !== session) return;
      armTimeout(6500);
      if (iphoneSafari) {
        status.textContent = text("تفضّل، احكي طلبك", "Go ahead, say your request");
        return;
      }
      result.dataset.state = "listening";
      status.textContent = text("عم بسمعك…", "Listening…");
    };
    session.onspeechstart = () => {
      if ((!iphoneSafari && !androidChrome) || active !== session || finalText) return;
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
      if (heard) armTimeout(finalText ? 2500 : 4500);
    };
    session.onerror = event => {
      if (active === session) promptUser(errors[event.error] || retry);
    };
    session.onend = () => {
      if (active !== session) return;
      releaseAudio();
      active = null;
      if (!finalText) return promptUser(retry);
      result.dataset.state = "processing";
      status.textContent = text("عم نحدّد طلبك…", "Matching your request…");
      timer = setTimeout(() => {
        document.dispatchEvent(new Event("voice-cancel"));
        promptUser(text("تأخّر تحميل الدليل. جرّب مجدداً.", "Directory loading slowly. Try again."));
      }, 8000);
      document.dispatchEvent(new CustomEvent("voice-query", { detail:{text:finalText, missing, respond} }));
    };
    armTimeout(15000);
    session.start();
  } catch (error) {
    promptUser(error.name === "NotAllowedError" ? denied : retry);
  }
}

const mobileDevice = navigator.userAgentData?.mobile ||
  /Android|iPhone|iPad|iPod|Mobile|Windows Phone/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
if ((!mobileDevice || androidChrome || (iphoneSafari && AudioEngine)) && Recognition && window.isSecureContext && result.showModal) {
  toggle.hidden = false;
  label.textContent = idle;
  cancel.textContent = text("إلغاء", "Cancel");
  type.textContent = text("كمّل كتابة", "Type instead");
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
  window.addEventListener("pagehide", () => { if (result.open) closeVoice(); });
}
