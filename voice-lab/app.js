const el = id => document.getElementById(id);
const load = el("load"), record = el("record"), bar = el("bar"), phrase = el("phrase");
const state = message => { el("state").textContent = message; };
let engine, recorder, timer, discarded = false;
const modelURL = new URL("./tiny.bin", import.meta.url).href;

async function model() {
  let cache;
  try {
    cache = await caches.open("ana-whisper-tiny-q5-1-v1");
    const saved = await cache.match(modelURL);
    if (saved) {
      const blob = await saved.blob();
      if (blob.size === bar.max) return blob;
    }
  } catch {}
  const response = await fetch(modelURL);
  if (!response.ok) throw Error("model");
  const reader = response.body.getReader();
  const chunks = [];
  bar.hidden = false;
  bar.value = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    chunks.push(value);
    bar.value += value.length;
    state("تنزيل النموذج " + Math.round(bar.position * 100) + "٪");
  }
  const blob = new Blob(chunks, {type:"application/octet-stream"});
  if (blob.size !== bar.max) throw Error("incomplete");
  try { await cache?.put(modelURL, new Response(blob)); } catch {}
  return blob;
}

load.onclick = async () => {
  load.disabled = true;
  state("عم نجهّز المحرّك…");
  let url;
  try {
    const [{initWhisper, configureWasm}, blob] = await Promise.all([import("./index.js"), model()]);
    state("عم نفتح النموذج على جهازك…");
    configureWasm({threads:false});
    url = URL.createObjectURL(blob);
    engine = await initWhisper({filePath:url,useGpu:false});
    el("setup").hidden = true;
    el("controls").hidden = false;
    state("جاهز. اضغط للتسجيل واحكي بعد ظهور العدّاد.");
  } catch(e) {
    console.error(e);
    state("تعذّر تجهيز النموذج. تأكّد من الاتصال والمساحة المتاحة وجرّب مجدداً.");
    load.disabled = false;
  } finally {
    if (url) URL.revokeObjectURL(url);
    bar.hidden = true;
  }
};

async function decode(blob) {
  const ctx = new OfflineAudioContext(1,16000,16000);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  return audio.getChannelData(0).slice(0,128000);
}

async function transcribe(blob) {
  state("عم نحوّل الصوت لنصّ على جهازك…");
  const start = performance.now();
  const pcm = await decode(blob);
  if (pcm.length < 4800 || !pcm.some(x => Math.abs(x) > 0.006)) {
    state("الصوت قصير أو منخفض. قرّب الميكروفون وجرّب مجدداً.");
    return;
  }
  const {promise} = engine.transcribeData(pcm, {
    language:el("lang").value, maxThreads:1, audioCtx:"auto",
    singleSegment:true, temperatureInc:0, bestOf:1
  });
  const data = await promise;
  phrase.value = data.result.trim();
  el("out").hidden = false;
  state(phrase.value ? "هيك فهمنا طلبك" : "ما قدرنا نميّز الكلام. جرّب مرّة تانية.");
  el("note").textContent = "التسجيل " + (pcm.length/16000).toFixed(1) + " ث · التحويل " + ((performance.now()-start)/1000).toFixed(1) + " ث";
}

function stop() {
  clearInterval(timer);
  if (recorder?.state === "recording") {
    record.disabled = true;
    recorder.stop();
  }
}
function reset() {
  clearInterval(timer);
  recorder?.stream.getTracks().forEach(t=>t.stop());
  recorder = null;
  record.disabled = el("lang").disabled = false;
  record.textContent = "ابدأ التسجيل";
  record.classList.remove("live");
}
record.onclick = async () => {
  if (recorder) return stop();
  record.disabled = el("lang").disabled = true;
  el("out").hidden = true;
  el("note").textContent = "";
  state("بانتظار إذن الميكروفون…");
  discarded = false;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio:true});
    if (discarded) throw Error("hidden");
    recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      stream.getTracks().forEach(t=>t.stop());
      try {
        if (!discarded) await transcribe(new Blob(chunks,{type:chunks[0]?.type || recorder.mimeType}));
        else state("توقّف التسجيل.");
      } catch(e) {
        console.error(e);
        state("تعذّرت قراءة الصوت أو معالجته. جرّب تسجيلاً أقصر.");
      } finally { reset(); }
    };
    recorder.start();
    record.disabled = false;
    record.classList.add("live");
    record.textContent = "إيقاف وتحويل";
    const start = performance.now();
    const tick = () => {
      const left = Math.ceil(8 - (performance.now()-start)/1000);
      if (left <= 0) return stop();
      state("عم نسجّل… باقي " + left + " ث");
    };
    timer = setInterval(tick,150);
    tick();
  } catch(e) {
    stream?.getTracks().forEach(t=>t.stop());
    reset();
    state("تعذّر فتح الميكروفون. تأكّد من إذن التسجيل بالمتصفّح.");
  }
};
document.addEventListener("visibilitychange",()=>{
  if(document.hidden) { discarded = true; stop(); }
});
el("go").onclick = () => {
  const text = phrase.value.trim().replace(/[.،؟!]+$/g,"");
  if (!text) return phrase.focus();
  state("عم نطابق الطلب مع الدليل…");
  document.dispatchEvent(new CustomEvent("voice-query",{detail:{text,missing:"",respond(field,summary,submit){
    if (submit) submit();
    else state("حدّد الخدمة والبلدة بنفس الجملة، مثلاً «بدي حلاق بالمرج».");
  }}}));
};
phrase.onkeydown = e => {if(e.key==="Enter") el("go").click();};
if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia || !window.WebAssembly) {
  load.disabled = true;
  state("المتصفّح ما بيدعم هالتجربة. فيك تستعمل البحث بالصفحة الرئيسية.");
}
