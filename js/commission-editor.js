const planKeys = ["registration", "renewal"];

// Amounts are cents or hundredths of a percent. Round each commission to a cent.
export function splitCommission(total, sale) {
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid total");
  const share = rule => {
    if (!rule) return 0;
    const {unit, value} = rule;
    if (!Number.isSafeInteger(value) || value < 0 || !["usd","percent"].includes(unit) ||
        (unit === "percent" && value > 10000)) throw new Error("Invalid rate");
    return unit === "percent" ? Math.round(total * value / 10000) : value;
  };
  if ([sale.seller,sale.leader].reduce((sum,r) => sum + (r?.unit === "percent" ? r.value : 0),0) > 10000) throw new Error("Over allocation");
  const seller = share(sale.seller), leader = share(sale.leader);
  if (seller + leader > total) throw new Error("Over allocation");
  return {seller, leader, company:total - seller - leader};
}

export function commissionEditor(form, account = {}) {
  const en = document.documentElement.lang === "en";
  const t = (ar, english) => en ? english : ar;
  const box = document.createElement("fieldset");
  box.className = "commission-editor";
  box.innerHTML = `<legend>${t("عمولات هذا المندوب","This representative’s commissions")}</legend>
    <p>${t("حدّد حصة البائع وحصة قائده من المبلغ المقبوض. اترك الحقل فارغاً إذا لم تتفق على العمولة بعد. الصفر يعني بلا عمولة.","Enter each share of the amount received. Blank means unset. Zero means no commission.")}</p>
    <label>${t("مبلغ تجريبي بالدولار للمعاينة فقط","Sample amount in USD for preview only")}
      <input class="sample" type="number" min="0" step="0.01" value="10"></label>`;
  const role = form.elements.teamRole;
  const parent = form.elements.leaderUid;
  const sample = box.querySelector(".sample");
  const rows = {};
  function rate(row, title, rule) {
    const label = document.createElement("label");
    label.innerHTML = `<span>${title}</span><span class="rate">
      <input type="number" dir="ltr" min="0" step="0.01" placeholder="—">
      <select aria-label="${title}"><option value="usd">USD</option><option value="percent">%</option></select></span>`;
    const input = label.querySelector("input"), select = label.querySelector("select");
    if (rule) {
      input.defaultValue = String(rule.value / 100);
      select.value = rule.unit;
    }
    row.append(label);
    return {label, input, select, read:() => {
      input.max = select.value === "percent" ? "100" : "999999";
      return input.value === "" ? null : {unit:select.value,value:Math.round(input.valueAsNumber * 100)};
    }};
  }
  for (const key of planKeys) {
    const row = document.createElement("div");
    row.className = "commission-row";
    const name = key === "registration" ? t("التسجيل","Registration") : t("التجديد","Renewal");
    row.innerHTML = "<strong>" + name + "</strong>";
    const sale = account.commissions?.[key];
    const seller = rate(row,t("حصة المندوب","Seller share"),sale?.seller);
    const leader = rate(row,t("حصة قائد الفريق","Leader share"),sale?.leader);
    const suggest = document.createElement("button");
    suggest.type = "button";
    suggest.className = "plain-button";
    suggest.onclick = () => {
      const member = role.value === "member";
      seller.select.value = "percent";
      seller.input.value = member ? "30" : "40";
      if (member) {
        leader.select.value = "percent";
        leader.input.value = "20";
      }
      refresh();
    };
    const preview = document.createElement("output");
    row.append(suggest,preview);
    rows[key] = {seller,leader,preview,suggest};
    box.append(row);
  }
  form.insertBefore(box, form.querySelector("button"));
  function refresh() {
    const member = role.value === "member";
    const plan = {};
    for (const key of planKeys) {
      const {seller,leader,preview,suggest} = rows[key];
      const sellerName = member ? t("المندوب","Seller") : t("قائد الفريق","Team leader");
      const title = member ? t("حصة المندوب","Seller share") : t("حصة القائد من بيعه المباشر","Leader’s direct sale share");
      seller.label.firstElementChild.textContent = title;
      seller.select.setAttribute("aria-label",title);
      suggest.textContent = member
        ? t("اقترح ٣٠٪ للمندوب و٢٠٪ للقائد و٥٠٪ لأنا بدي","Use 30% seller, 20% leader, 50% ANA BADDE")
        : t("اقترح ٤٠٪ للقائد و٦٠٪ لأنا بدي","Use 40% leader, 60% ANA BADDE");
      leader.label.hidden = !member;
      leader.input.disabled = leader.select.disabled = !member;
      const sale = {seller:seller.read(),leader:member ? leader.read() : null};
      plan[key] = sale;
      seller.input.setCustomValidity("");
      preview.removeAttribute("data-error");
      if (!sale.seller || (member && !sale.leader)) {
        preview.textContent = t("العمولة غير مكتملة","Commission not fully set");
        continue;
      }
      try {
        const shares = splitCommission(Math.round(sample.valueAsNumber * 100),sale);
        const usd = n => "$" + (n / 100).toFixed(2);
        preview.textContent = [sellerName+" "+usd(shares.seller),
          member && t("قائد الفريق","Leader")+" "+usd(shares.leader),
          t("أنا بدي","ANA BADDE")+" "+usd(shares.company)].filter(Boolean).join(" · ");
      } catch {
        preview.dataset.error = "true";
        preview.textContent = t("راجع المبلغ والحصص. لا يمكن أن تتجاوز العمولات المبلغ المقبوض.","Check shares and amount. Commissions cannot exceed the payment.");
        seller.input.setCustomValidity(preview.textContent);
      }
    }
    return plan;
  }
  parent.addEventListener("change", () => {
    for (const {leader} of Object.values(rows)) leader.input.value = "";
    refresh();
  });
  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);
  form.addEventListener("reset", () => queueMicrotask(refresh));
  refresh();
  return {read:refresh,lock:locked => {box.disabled = locked;}};
}
