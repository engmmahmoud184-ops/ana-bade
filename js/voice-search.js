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
let failures = 0;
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

function fallback(message) {
  failures++;
  promptUser(message);
  hint.textContent = text("اضغط على الخانة واستعمل ميكروفون لوحة المفاتيح، ثم اضغط «دوّر الآن».", "Tap the field, use keyboard dictation, then tap Search now.");
  dictated.hidden = false;
  dictated.value = "";
}

function processRequest(value) {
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

dictated.oninput = () => { search.hidden = !dictated.value.trim(); };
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
  clearTimeout(timer);
  document.dispatchEvent(new Event("voice-cancel"));
  const session = active;
  active = null;
  result.close();
  session?.abort();
}

function promptUser(message) {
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
  if (active) return;
  dictated.hidden = search.hidden = arabic.hidden = next.hidden = type.hidden = true;
  result.dataset.state = "starting";
  transcript.textContent = known;
  hint.textContent = arabicPlace ? "قل اسم البلدة أو المنطقة بالعربي" : question();
  status.textContent = text("عم نجهّز الميكروفون…", "Starting microphone…");
  if (!result.open) result.showModal();
  cancel.focus();
  try {
    const session = new Recognition();
    let finalText = "";
    let partial = "";
    active = session;
    session.lang = english && !arabicPlace ? "en-US" : failures % 2 ? "ar-SA" : "ar-LB";
    session.continuous = false;
    session.interimResults = failures % 2 === 0;
    session.onstart = () => {
      if (active !== session) return;
      result.dataset.state = "listening";
      status.textContent = text("عم بسمعك…", "Listening…");
    };
    session.onresult = event => {
      if (active !== session) return;
      const entries = Array.from(event.results);
      const heard = entries.map(entry => entry[0].transcript.trim()).join(" ").trim();
      transcript.textContent = [known, heard].filter(Boolean).join(" · ");
      if (heard) partial = heard;
      if (heard && entries.every(entry => entry.isFinal)) finalText = heard;
    };
    session.onerror = event => {
      if (active !== session) return;
      if (finalText && event.error === "no-speech") {
        active = null;
        return processRequest(finalText);
      }
      fallback(errors[event.error] || text("توقّف التعرّف على الصوت", "Speech recognition stopped") + " (" + event.error + ")");
      if (partial) { dictated.value = partial; dictated.oninput(); }
    };
    session.onend = () => {
      if (active !== session) return;
      active = null;
      if (finalText) return processRequest(finalText);
      if (!partial) return fallback(text("انتهى الاستماع من دون نصّ", "Listening ended without a transcript"));
      fallback(text("تأكّد من الكلام قبل البحث", "Check the transcript before searching"));
      dictated.value = partial;
      dictated.oninput();
    };
    session.start();
  } catch (error) {
    fallback(error.name === "NotAllowedError" ? denied : retry);
  }
}

if (Recognition && window.isSecureContext && result.showModal) {
  toggle.hidden = false;
  label.textContent = idle;
  cancel.textContent = text("إلغاء", "Cancel");
  type.textContent = text("كمّل كتابة", "Type instead");
  toggle.addEventListener("click", () => {
    missing = known = "";
    failures = 0;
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
