import { app } from "./firebase.js";


const panel = document.querySelector("#traffic");
const content = panel.querySelector("section");
const refresh = panel.querySelector("button");
const status = panel.querySelector("p");
const number = n => n == null ? "—" : n.toLocaleString("en-US");
function render({days,start,legacy}) {
  const sum = (key,n=30)=>days.slice(0,n).reduce((total,d)=>total+(d[key]||0),0);
  const available = d=>start && d.day >= start;
  const today = days[0].visits || 0;
  const yesterday = days[1].visits || 0;
  const growth = yesterday ? ((today-yesterday)/yesterday*100).toFixed(1)+"%" : "—";
  const cards = [
    ["زيارات اليوم",start ? today : null],["زيارات أمس",available(days[1]) ? yesterday : null],
    ["آخر ٧ أيام",start && sum("visits",7)],["آخر ٣٠ يوماً",start && sum("visits")],
    ["متصفحات فريدة اليوم",start && (days[0].unique||0)],["مشاهدات اليوم",start && (days[0].views||0)],
    ["التغيّر عن أمس",growth],["مشاهدات الرئيسية التراكمية",legacy]
  ];
  const peak = Math.max(1,...days.map(d=>d.visits||0));
  const bars = [...days].reverse().map(d=>{
    const count = available(d) ? d.visits||0 : null;
    return `<div title="${d.day} · ${number(count)}"><b>${number(count)}</b><i style="height:${100*count/peak}px"></i><small>${d.day.slice(8)}</small></div>`;
  });
  const sources = {facebook:"فيسبوك",instagram:"إنستغرام",google:"غوغل",direct:"مباشر أو غير معروف",other:"أخرى"};
  content.innerHTML = `<div class="traffic-cards">${cards.map(([label,n])=>`<div>${label}<strong dir="ltr">${number(n)}</strong></div>`).join("")}</div>
    <h3>الزيارات اليومية خلال آخر ٣٠ يوماً</h3>
    <div class="traffic-bars" dir="ltr">${bars.join("")}</div>
    <h3>مصادر الزيارات خلال آخر ٣٠ يوماً</h3>
    <div class="traffic-sources">${Object.entries(sources).map(([key,label])=>`<span>${label} <b>${number(start && sum(key))}</b></span>`).join("")}</div>
    <small>تشمل الفترات اليوم الجاري. تبدأ زيارة جديدة بعد ٣٠ دقيقة من الخمول أو عند منتصف الليل. يُحسب كل متصفّح مرة يومياً. عدّاد الرئيسية مستقل ويشمل إعادة تحميل الصفحة.</small>`;
  const chart = content.querySelector(".traffic-bars");
  chart.scrollLeft = chart.scrollWidth;
  status.textContent = start ? `بتوقيت بيروت · اليوم ${days[0].day} · بداية التتبّع ${start}` : "لم تُسجّل زيارات بعد.";
}
let version = 0;
export function clearTraffic() {
  version++;
  content.replaceChildren();
  status.textContent = "";
}
export async function loadTraffic() {
  const request = ++version;
  refresh.disabled = true;
  status.textContent = "جارٍ تحميل الإحصائيات…";
  try {
    const { getFunctions, httpsCallable } = await import("https://www.gstatic.com/firebasejs/12.18.0/firebase-functions.js");
    const result = await httpsCallable(getFunctions(app),"trafficReport")();
    if (request === version) render(result.data);
  } catch {
    if (request === version) status.textContent = "تعذّر تحديث الإحصائيات. تحقّق من الاتصال وتفعيل خدمة الإحصائيات.";
  } finally {
    if (request === version) refresh.disabled = false;
  }
}
refresh.onclick = loadTraffic;
