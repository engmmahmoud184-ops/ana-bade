export function statusTools(id, name) {
  const en = window.AnaBadeI18n?.language() === "en";
  const text = (ar, english) => en ? english : ar;
  const url = new URL("https://share.anabadde.com/p");
  url.searchParams.set("id", id);
  url.searchParams.set("v", "6");
  const box = document.createElement("div");
  box.className = "status-tools";
  const copy = document.createElement("button");
  const show = document.createElement("button");
  copy.type = show.type = "button";
  copy.textContent = text("نسخ رابط حالة واتساب", "Copy WhatsApp Status link");
  const previewLabel = text("معاينة الكارد", "Preview card");
  show.textContent = previewLabel;
  show.setAttribute("aria-expanded", "false");
  const feedback = document.createElement("small");
  feedback.setAttribute("role","status");
  const preview = document.createElement("a");
  preview.href = url.href;
  preview.target = "_blank";
  preview.rel = "noopener";
  preview.hidden = true;
  show.addEventListener("click", () => {
    if (!preview.firstChild) {
      const image = document.createElement("img");
      image.alt = name || previewLabel;
      image.width = image.height = 960;
      image.onerror = () => {
        preview.textContent = text("تعذّرت المعاينة. افتح البروفايل", "Preview unavailable. Open profile");
      };
      image.src = url.href + "&image=1";
      preview.append(image);
    }
    preview.hidden = !preview.hidden;
    show.setAttribute("aria-expanded", String(!preview.hidden));
    show.textContent = preview.hidden ? previewLabel : text("إخفاء الكارد", "Hide card");
  });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url.href);
      feedback.textContent = text("تم النسخ. الصق الرابط بحالة واتساب نصّية.", "Copied. Paste in a WhatsApp text status.");
    } catch {
      const field = document.createElement("input");
      field.readOnly = true;
      field.dir = "ltr";
      field.value = url.href;
      field.setAttribute("aria-label", copy.textContent);
      feedback.textContent = text("انسخ الرابط يدوياً", "Copy the link manually");
      feedback.append(field);
      field.focus();
      field.select();
    }
  });
  box.append(copy, show, feedback, preview);
  return box;
}
