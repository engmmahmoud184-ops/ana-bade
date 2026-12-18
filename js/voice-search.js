const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const trials = document.querySelectorAll("[data-mode]");
const info = document.querySelector("#trial-info");
let mode = 1;
let context;
function releaseAudio() {
  const old = context;
  context = null;
  if (old && old.state !== "closed") old.close().catch(() => {});
}
function countTrial(button, increment = 0) {
  const key = "voice-trial-v9-" + button.dataset.mode;
  let count = Number(button.dataset.count || 0);
  try { count = Number(sessionStorage.getItem(key) || count); } catch {}
  count += increment;
  button.dataset.count = count;
  button.querySelector(".count").textContent = "عدد المحاولات " + count;
  try { sessionStorage.setItem(key, count); } catch {}
}
const result = document.querySelector("#voice-result");
const status = document.querySelector("#voice-status");
const transcript = document.querySelector("#voice-transcript");
const english = window.AnaBadeI18n?.language() === "en";
const text = (ar, en) => english ? en : ar;
let active = null;
const canListen = Boolean(Recognition && window.isSecureContext);
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let cue = null;
let keyboardMode = !canListen;
let watchdog;

const hint = document.querySelector("#voice-hint");
const next = document.querySelector("#voice-next");
const arabic = document.querySelector("#voice-arabic");
const cancel = document.querySelector("#voice-cancel");
const type = document.querySelector("#voice-type");
let missing = "";
let known = "";
let timer;

const dictated = document.createElement("input");
dictated.type = "text";
dictated.dir = "auto";
dictated.enterKeyHint = "search";
dictated.placeholder = text("احكي أو اكتب هون", "Dictate or type here");
dictated.setAttribute("aria-label", dictated.placeholder);
dictated.style.cssText = "box-sizing:border-box;width:100%;margin-top:12px;padding:12px;border:1px solid #84b7a1;border-radius:12px;font:inherit;font-size:18px";
dictated.hidden = true;
hint.after(dictated);
const search = document.createElement("button");
search.type = "button";
search.textContent = text("دوّر الآن", "Search now");
search.hidden = true;
next.before(search);

function fallback(partial = "") {
  releaseAudio();
  clearTimeout(watchdog);
  active = null;
  keyboardMode = true;
  result.dataset.state = "keyboard";
  status.textContent = partial ? text("تأكّد من طلبك", "Check your request")
    : missing ? question() : text("شو بدّك ووين؟", "What do you need and where?");
  transcript.textContent = known;
  hint.textContent = text("اضغط على الخانة واستعمل ميكروفون الكيبورد أو اكتب طلبك، ثم اضغط «دوّر الآن».", "Tap the field, dictate with the keyboard mic or type, then tap Search now.");
  dictated.placeholder = missing === "location" ? text("مثلاً، المرج", "e.g. Al Marj")
    : missing === "service" ? text("مثلاً، طبيب أسنان", "e.g. dentist")
    : text("بدي طبيب أسنان بالمرج", "I need a dentist in Al Marj");
  dictated.setAttribute("aria-label", status.textContent);
  dictated.hidden = false;
  dictated.value = partial;
  search.hidden = false;
  search.disabled = !partial.trim();
  next.hidden = arabic.hidden = type.hidden = true;
  next.hidden = !canListen;
  next.textContent = text("جرّب الصوت من جديد", "Retry microphone");
  arabic.hidden = !canListen || !english || missing !== "location";
  if (!result.open) result.showModal();
  dictated.focus();
}

function processRequest(value) {
  clearTimeout(watchdog);
  dictated.hidden = search.hidden = next.hidden = arabic.hidden = type.hidden = true;
  result.dataset.state = "processing";
  status.textContent = text("عم نحدّد طلبك…", "Matching your request…");
  hint.textContent = "";
  transcript.textContent = [known, value].filter(Boolean).join(" · ");
  timer = setTimeout(() => {
    document.dispatchEvent(new Event("voice-cancel"));
    promptUser(text("تأخّر تحميل الدليل. جرّب مجدداً.", "Directory loading slowly. Try again."));
  }, 8000);
  document.dispatchEvent(new CustomEvent("voice-query", { detail:{text:value, missing, respond} }));
}

dictated.oninput = () => { search.disabled = !dictated.value.trim(); };
search.onclick = () => {
  if (!search.hidden && dictated.value.trim()) processRequest(dictated.value.trim());
};
dictated.onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    search.click();
  }
};
const question = () => missing === "location" ? text("بأي بلدة أو منطقة؟", "Which town or region?")
  : missing === "service" ? text("شو الخدمة اللي بدّك ياها؟", "What service do you need?")
  : text("قل مثلاً «بدي طبيب أسنان بالمرج»", "Try “I need a dentist in Al Marj”");

function closeVoice() {
  releaseAudio();
  clearTimeout(watchdog);
  if (cue) {
    cue = null;
    window.speechSynthesis.cancel();
  }
  clearTimeout(timer);
  document.dispatchEvent(new Event("voice-cancel"));
  const session = active;
  active = null;
  result.close();
  session?.abort();
}

function promptUser(message) {
  if (keyboardMode) {
    fallback();
    status.textContent = message;
    return;
  }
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

function startListening(arabicPlace = false) {
  if (active || cue) return;
  if (!canListen) return fallback();
  keyboardMode = false;
  clearTimeout(watchdog);
  dictated.blur();
  dictated.hidden = search.hidden = arabic.hidden = next.hidden = type.hidden = true;
  result.dataset.state = "starting";
  transcript.textContent = known;
  hint.textContent = arabicPlace ? "قل اسم البلدة أو المنطقة بالعربي" : question();
  status.textContent = text("عم نجهّز الميكروفون…", "Starting microphone…");
  if (!result.open) result.showModal();
  cancel.focus();
  const button = document.querySelector('[data-mode="' + mode + '"]');
  countTrial(button, 1);
  hint.textContent = "اختبار " + mode + " · " + hint.textContent;
  if (mode !== 1) {
    const fail = () => {
      fallback();
      status.textContent = "تعذّرت تهيئة الصوت. جرّب الطريقة الأولى.";
    };
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      const current = context = new Audio();
      watchdog = setTimeout(fail, 5000);
      current.resume().then(() => {
        if (context !== current) return;
        clearTimeout(watchdog);
        if (mode === 2) return beginRecognition(arabicPlace);
        status.textContent = "لحظة قبل الاستماع…";
        watchdog = setTimeout(() => {
          if (context === current) beginRecognition(arabicPlace);
        }, 1200);
      }, () => { if (context === current) fail(); });
    } catch { fail(); }
    return;
  }
  // WebKit 321436: prime iOS audio and allow recognition to end naturally.
  if (appleMobile && window.speechSynthesis && window.SpeechSynthesisUtterance && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
    const prompt = new SpeechSynthesisUtterance(english && !arabicPlace ? "Go ahead" : "تفضّل");
    prompt.lang = english && !arabicPlace ? "en-US" : "ar-SA";
    cue = prompt;
    const begin = () => {
      if (cue !== prompt) return;
      cue = null;
      clearTimeout(watchdog);
      beginRecognition(arabicPlace);
    };
    prompt.onend = prompt.onerror = begin;
    watchdog = setTimeout(() => {
      if (cue !== prompt) return;
      prompt.onend = prompt.onerror = null;
      window.speechSynthesis.cancel();
      begin();
    }, 3000);
    try { window.speechSynthesis.speak(prompt); } catch { begin(); }
    return;
  }
  beginRecognition(arabicPlace);
}

function beginRecognition(arabicPlace) {
  try {
    const session = new Recognition();
    let finalText = "";
    let partial = "";
    active = session;
    function finishSession(abort = false) {
      if (active !== session) return;
      active = null;
      releaseAudio();
      clearTimeout(watchdog);
      if (abort) {
        try { session.abort(); } catch { /* Already closed by the browser. */ }
      }
      if (finalText) processRequest(finalText);
      else fallback(partial);
    }
    function deadline(ms) {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => finishSession(true), ms);
    }
    session.lang = english && !arabicPlace ? "en-US" : "ar-LB";
    session.continuous = false;
    session.interimResults = true;
    session.onstart = () => {
      if (active !== session) return;
      deadline(6500);
      status.textContent = text("تفضّل، احكي طلبك", "Go ahead, say your request");
    };
    session.onspeechstart = () => {
      if (active !== session || finalText) return;
      result.dataset.state = "listening";
      deadline(10000);
      status.textContent = text("عم بسمعك…", "Listening…");
    };
    session.onresult = event => {
      if (active !== session) return;
      const entries = Array.from(event.results);
      const heard = entries.map(entry => entry[0].transcript.trim()).join(" ").trim();
      transcript.textContent = [known, heard].filter(Boolean).join(" · ");
      if (heard) partial = heard;
      if (heard && entries.every(entry => entry.isFinal)) {
        finalText = heard;
        // Some sessions return a final transcript without ever firing end.
        deadline(appleMobile ? 2500 : 350);
        if (!appleMobile) {
          try { session.stop(); } catch { /* The deadline still releases the session. */ }
        }
      } else if (heard && !finalText) {
        deadline(4500);
      }
    };
    session.onerror = () => finishSession(!appleMobile);
    session.onend = () => finishSession();
    deadline(15000);
    session.start();
  } catch (error) {
    fallback();
  }
}

if (result.showModal && canListen) {
  cancel.textContent = text("إلغاء", "Cancel");
  type.textContent = text("كمّل كتابة", "Type instead");
  for (const button of trials) {
    countTrial(button);
    button.disabled = false;
    button.addEventListener("click", () => {
      mode = Number(button.dataset.mode);
      missing = known = "";
      startListening();
    });
  }
  next.addEventListener("click", () => startListening());
  arabic.addEventListener("click", () => startListening(true));
  cancel.addEventListener("click", closeVoice);
  type.addEventListener("click", () => {
    closeVoice();
    document.querySelector(missing === "location" ? "#location-search" : "#service-search").focus();
  });
  result.addEventListener("cancel", event => { event.preventDefault(); closeVoice(); });
  window.addEventListener("pagehide", () => { if (result.open) closeVoice(); });
} else {
  info.textContent = "التعرّف الصوتي غير متاح بهالمتصفّح. فيك تستعمل البحث الكتابي.";
}
