/* BudgetSmart v2.4.2 — credit-card drill-down, archive/restore and distinct card colours.
 * This enhancement deliberately leaves personalFinanceTracker_v2 untouched.
 * Archived card names are stored separately; transaction history is never deleted.
 */
(() => {
  "use strict";

  const DATA_KEY = "personalFinanceTracker_v2";
  const ARCHIVE_KEY = "budgetSmartArchivedCards_v1";
  const PALETTES = [
    { bg: "linear-gradient(135deg,#123b67 0%,#246fa8 100%)", ink: "#ffffff", muted: "#e4effb", chip: "#ffffff20", border: "#ffffff35", accent: "#b9e4ff" },
    { bg: "linear-gradient(135deg,#075b46 0%,#11966d 100%)", ink: "#ffffff", muted: "#d8f7eb", chip: "#ffffff20", border: "#ffffff38", accent: "#a7f3d0" },
    { bg: "linear-gradient(135deg,#713b12 0%,#c47b1a 100%)", ink: "#ffffff", muted: "#fff0d6", chip: "#ffffff22", border: "#ffffff40", accent: "#ffe0a3" },
    { bg: "linear-gradient(135deg,#4b2a78 0%,#8056bf 100%)", ink: "#ffffff", muted: "#eee4ff", chip: "#ffffff20", border: "#ffffff38", accent: "#d9c2ff" },
    { bg: "linear-gradient(135deg,#8b294b 0%,#c84d70 100%)", ink: "#ffffff", muted: "#ffe5ed", chip: "#ffffff20", border: "#ffffff38", accent: "#ffc3d5" },
    { bg: "linear-gradient(135deg,#155e75 0%,#0e9ab0 100%)", ink: "#ffffff", muted: "#daf7fb", chip: "#ffffff20", border: "#ffffff38", accent: "#a5f3fc" },
    { bg: "linear-gradient(135deg,#414b5c 0%,#75849c 100%)", ink: "#ffffff", muted: "#edf2f8", chip: "#ffffff20", border: "#ffffff38", accent: "#dce5f1" },
    { bg: "linear-gradient(135deg,#55531a 0%,#96921c 100%)", ink: "#ffffff", muted: "#f7f6d8", chip: "#ffffff20", border: "#ffffff38", accent: "#f1ef9e" },
    { bg: "linear-gradient(135deg,#164e63 0%,#287e9c 100%)", ink: "#ffffff", muted: "#dff5ff", chip: "#ffffff20", border: "#ffffff38", accent: "#b8e8ff" },
    { bg: "linear-gradient(135deg,#854d0e 0%,#b45309 100%)", ink: "#ffffff", muted: "#ffedd5", chip: "#ffffff20", border: "#ffffff38", accent: "#fed7aa" }
  ];

  const $ = (id) => document.getElementById(id);
  const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");
  const keyOf = (value) => clean(value).normalize("NFKC").toLocaleLowerCase("en-IN").replace(/\s+/g, " ");
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(value) || 0);
  const dateLabel = (value) => {
    const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(+m[1], +m[2] - 1, +m[3])) : String(value || "");
  };
  const selectedMonth = () => ($("monthPicker")?.value || new Date().toISOString().slice(0, 7));

  function readTransactions() {
    try {
      const saved = JSON.parse(localStorage.getItem(DATA_KEY) || "null");
      return saved && Array.isArray(saved.transactions) ? saved.transactions : [];
    } catch (error) {
      console.warn("BudgetSmart card details could not read the saved transactions.", error);
      return [];
    }
  }
  function readArchived() {
    try {
      const value = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || "[]");
      return Array.isArray(value) ? value.map(keyOf).filter(Boolean) : [];
    } catch (_) { return []; }
  }
  function writeArchived(keys) {
    try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify([...new Set(keys)])); }
    catch (error) { alert("The browser could not save the card-list change. Please check available browser storage and try again."); throw error; }
  }
  function isPurchase(tx) {
    return tx && String(tx.type || "expense").toLowerCase() === "expense" && /credit\s*card/i.test(String(tx.payment || ""));
  }
  function isCardTx(tx) {
    return isPurchase(tx) || String(tx.type || "").toLowerCase() === "cardpayment" || String(tx.type || "").toLowerCase() === "cardreward";
  }
  function belongsTo(tx, cardKey) { return isCardTx(tx) && keyOf(tx.account) === cardKey; }
  function labelType(type) {
    return ({ expense: "Purchase", cardPayment: "Bill payment", cardReward: "Cashback / reward credit" })[type] || String(type || "Transaction");
  }
  function periodText(tx) {
    if (tx.type !== "cardPayment") return "";
    if (tx.billPeriodMode === "range" && tx.billPeriodStart && tx.billPeriodEnd) return `Statement: ${dateLabel(tx.billPeriodStart)} – ${dateLabel(tx.billPeriodEnd)}`;
    return tx.billPeriod ? `Statement: ${tx.billPeriod}` : "Statement period not specified";
  }

  // Derive the outstanding amount using the statement period recorded on bill payments.
  // Exact date-range periods are respected; month-based periods use the statement month.
  function outstandingForCard(transactions, cardKey, month) {
    const cardTx = transactions.filter((tx) => belongsTo(tx, cardKey));
    const payments = cardTx.filter((tx) => String(tx.type).toLowerCase() === "cardpayment");
    const monthStart = `${month}-01`;
    const [year, mm] = month.split("-").map(Number);
    const lastDay = String(new Date(year, mm, 0).getDate()).padStart(2, "0");
    const monthEnd = `${month}-${lastDay}`;
    const periods = new Map();

    payments.forEach((payment) => {
      let period;
      if (payment.billPeriodMode === "range" && payment.billPeriodStart && payment.billPeriodEnd) {
        if (payment.billPeriodEnd < monthStart || payment.billPeriodStart > monthEnd) return;
        period = { key: `range:${payment.billPeriodStart}:${payment.billPeriodEnd}`, start: payment.billPeriodStart, end: payment.billPeriodEnd, payments: [] };
      } else {
        if (String(payment.billPeriod || "") !== month) return;
        period = { key: `month:${month}`, start: monthStart, end: monthEnd, payments: [] };
      }
      if (!periods.has(period.key)) periods.set(period.key, period);
      periods.get(period.key).payments.push(payment);
    });

    let purchases = [];
    let periodPayments = [];
    let outstanding = 0;
    if (periods.size) {
      for (const period of periods.values()) {
        const inPeriod = cardTx.filter((tx) => isPurchase(tx) && tx.date >= period.start && tx.date <= period.end);
        const paid = period.payments.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
        const spent = inPeriod.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
        purchases.push(...inPeriod);
        periodPayments.push(...period.payments);
        outstanding += Math.max(0, spent - paid);
      }
    } else {
      purchases = cardTx.filter((tx) => isPurchase(tx) && String(tx.date || "").slice(0, 7) === month);
      outstanding = purchases.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
    }
    const unique = new Map();
    [...purchases, ...periodPayments].forEach((tx) => unique.set(String(tx.id || `${tx.date}|${tx.description}|${tx.amount}`), tx));
    return { amount: outstanding, transactions: [...unique.values()] };
  }

  function ensureModal() {
    if ($("bsCardDetailsModal")) return;
    const modal = document.createElement("div");
    modal.id = "bsCardDetailsModal";
    modal.className = "bs-card-modal";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="bs-card-modal-backdrop" data-bs-close="1"></div>
      <section class="bs-card-modal-panel" role="dialog" aria-modal="true" aria-labelledby="bsCardModalTitle">
        <div class="bs-card-modal-head"><div><p class="bs-card-modal-kicker">BUDGETSMART · CREDIT CARD DETAILS</p><h2 id="bsCardModalTitle">Card activity</h2><p id="bsCardModalSubtitle"></p></div><button type="button" class="bs-card-modal-close" aria-label="Close details" data-bs-close="1">×</button></div>
        <div id="bsCardModalList" class="bs-card-modal-list"></div>
      </section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (event) => { if (event.target.closest("[data-bs-close]")) closeModal(); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !modal.hidden) closeModal(); });
  }
  function closeModal() {
    const modal = $("bsCardDetailsModal");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("bs-modal-open");
  }
  function openDetails(cardName, metric, transactions, hint = "") {
    ensureModal();
    const modal = $("bsCardDetailsModal");
    const sorted = transactions.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    $("bsCardModalTitle").textContent = `${cardName} · ${metric}`;
    $("bsCardModalSubtitle").textContent = hint || `${sorted.length} related transaction${sorted.length === 1 ? "" : "s"}`;
    $("bsCardModalList").innerHTML = sorted.length ? sorted.map((tx) => {
      const meta = [dateLabel(tx.date), labelType(tx.type), tx.category, tx.payment, periodText(tx), tx.notes].filter(Boolean).join(" · ");
      const sign = tx.type === "cardReward" ? "+" : (tx.type === "cardPayment" ? "↔" : "−");
      const cls = tx.type === "cardReward" ? "positive" : "";
      return `<article class="bs-card-tx"><div class="bs-card-tx-main"><strong>${esc(tx.description || "Unspecified transaction")}</strong><small>${esc(meta)}</small></div><b class="bs-card-tx-amount ${cls}">${sign} ${money(tx.amount)}</b></article>`;
    }).join("") : `<div class="bs-card-empty">No ${esc(metric.toLowerCase())} found for this card and report period.</div>`;
    modal.hidden = false;
    document.body.classList.add("bs-modal-open");
    modal.querySelector(".bs-card-modal-close")?.focus();
  }

  function addStyles() {
    if ($("bsCardEnhancementStyles")) return;
    const style = document.createElement("style");
    style.id = "bsCardEnhancementStyles";
    style.textContent = `
      .card-carousel-slide.bs-card-themed{border:1px solid var(--bs-card-border)!important;background:var(--bs-card-bg)!important;color:var(--bs-card-ink)!important;box-shadow:0 10px 26px #13264c20!important;position:relative;overflow:hidden}
      .card-carousel-slide.bs-card-themed:before{content:"";position:absolute;right:-42px;top:-58px;width:165px;height:165px;border:1px solid #ffffff38;border-radius:50%;box-shadow:0 0 0 18px #ffffff0c,0 0 0 38px #ffffff08;pointer-events:none}
      .card-carousel-slide.bs-card-themed>*{position:relative;z-index:1}
      .card-carousel-slide.bs-card-themed h3{color:var(--bs-card-ink)!important;font-size:1.12rem;letter-spacing:.01em}
      .card-carousel-slide.bs-card-themed .cc-metric{background:var(--bs-card-chip)!important;border:1px solid #ffffff28;color:var(--bs-card-ink)}
      .card-carousel-slide.bs-card-themed .cc-metric span,.card-carousel-slide.bs-card-themed .cc-statement{color:var(--bs-card-muted)!important}
      .card-carousel-slide.bs-card-themed .cc-metric strong,.card-carousel-slide.bs-card-themed .cc-statement b{color:var(--bs-card-ink)!important}
      .card-carousel-slide.bs-card-themed .cc-statement-list{border-color:var(--bs-card-border)!important}
      .card-carousel-slide .bs-card-metric-trigger{cursor:pointer;transition:transform .15s ease,background .15s ease}
      .card-carousel-slide .bs-card-metric-trigger:hover,.card-carousel-slide .bs-card-metric-trigger:focus-visible{outline:2px solid var(--bs-card-accent);outline-offset:2px;transform:translateY(-1px)}
      .card-carousel-slide .bs-card-metric-trigger:after{content:"View details ↗";display:block;margin-top:5px;font-size:.62rem;font-weight:750;letter-spacing:.02em;color:var(--bs-card-accent)}
      .bs-card-count{margin-top:10px;text-align:right;color:var(--bs-card-muted);font-size:.7rem}
      .bs-card-remove-row{display:flex;justify-content:flex-end;margin-top:12px}
      .bs-card-remove{background:#ffffff18!important;color:var(--bs-card-ink)!important;border:1px solid #ffffff70!important;padding:7px 11px!important;font-size:.74rem!important}
      .bs-card-remove:hover{background:#ffffff2b!important}
      .bs-card-archive{margin-top:14px;padding:13px;border:1px dashed var(--line);border-radius:13px;background:#f8fafc}
      .bs-card-archive h3{margin:0 0 8px!important;font-size:.88rem!important}
      .bs-card-archive-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:.82rem}
      .bs-card-archive-row button{flex:0 0 auto}
      .bs-card-modal[hidden]{display:none!important}.bs-card-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px}
      .bs-card-modal-backdrop{position:absolute;inset:0;background:#07172dcc;backdrop-filter:blur(3px)}
      .bs-card-modal-panel{position:relative;width:min(720px,100%);max-height:min(84vh,820px);overflow:auto;background:#fff;color:#172033;border-radius:18px;box-shadow:0 22px 70px #0005;padding:18px}
      .bs-card-modal-head{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;border-bottom:1px solid #e3e9f2;padding-bottom:13px;margin-bottom:12px}
      .bs-card-modal-head h2{font-size:1.12rem;margin:0 0 4px}.bs-card-modal-head p{margin:0;color:#6c7890;font-size:.77rem}
      .bs-card-modal-kicker{font-size:.62rem!important;letter-spacing:.11em;font-weight:850;color:#1769aa!important;margin-bottom:6px!important}
      .bs-card-modal-close{width:36px;height:36px;flex:0 0 36px;padding:0;border-radius:50%;background:#edf2f8;color:#17395d;font-size:1.4rem}
      .bs-card-modal-list{display:grid;gap:8px}.bs-card-tx{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;padding:11px;border:1px solid #e3e9f2;border-radius:12px}
      .bs-card-tx-main{min-width:0}.bs-card-tx-main strong{display:block;font-size:.86rem;overflow-wrap:anywhere}.bs-card-tx-main small{display:block;color:#6c7890;font-size:.71rem;line-height:1.5;margin-top:4px;overflow-wrap:anywhere}
      .bs-card-tx-amount{white-space:nowrap;font-size:.86rem}.bs-card-empty{padding:22px;text-align:center;color:#6c7890;font-size:.85rem}
      body.bs-modal-open{overflow:hidden}
      @media(max-width:520px){.bs-card-modal{padding:8px}.bs-card-modal-panel{max-height:90vh;padding:14px}.bs-card-tx{grid-template-columns:1fr;gap:4px}.bs-card-tx-amount{text-align:right}}
    `;
    document.head.appendChild(style);
  }

  function archiveCard(cardName) {
    const cardKey = keyOf(cardName);
    if (!cardKey) return;
    const ok = window.confirm(`Remove ${cardName} from the active credit-card list?\n\nAll purchases, bill payments and cashback entries will remain saved in History and reports. This only archives the card tile; it does not delete transactions.`);
    if (!ok) return;
    writeArchived([...readArchived(), cardKey]);
    decorateCards();
  }
  function restoreCard(cardKey) {
    const names = readTransactions().filter((tx) => belongsTo(tx, cardKey)).map((tx) => clean(tx.account)).filter(Boolean);
    const display = names.sort((a, b) => names.filter((x) => x === b).length - names.filter((x) => x === a).length)[0] || cardKey;
    writeArchived(readArchived().filter((key) => key !== cardKey));
    decorateCards();
    const status = document.createElement("div");
    status.className = "notice success-note";
    status.textContent = `${display} is back in your active credit-card list.`;
    $("cardSummary")?.appendChild(status);
  }

  function decorateCards() {
    const summary = $("cardSummary");
    if (!summary) return;
    const transactions = readTransactions();
    const month = selectedMonth();
    const archived = new Set(readArchived());
    const slides = [...summary.querySelectorAll(".card-carousel-slide")];
    const visibleNames = [];

    slides.forEach((slide, index) => {
      const name = clean(slide.querySelector("h3")?.textContent);
      const cardKey = keyOf(name);
      if (!cardKey) return;
      slide.hidden = archived.has(cardKey);
      if (slide.hidden) return;
      visibleNames.push({ name, key: cardKey });
      const palette = PALETTES[index % PALETTES.length];
      slide.classList.add("bs-card-themed");
      slide.style.setProperty("--bs-card-bg", palette.bg);
      slide.style.setProperty("--bs-card-ink", palette.ink);
      slide.style.setProperty("--bs-card-muted", palette.muted);
      slide.style.setProperty("--bs-card-chip", palette.chip);
      slide.style.setProperty("--bs-card-border", palette.border);
      slide.style.setProperty("--bs-card-accent", palette.accent);

      const cardItems = transactions.filter((tx) => belongsTo(tx, cardKey));
      const monthItems = cardItems.filter((tx) => String(tx.date || "").slice(0, 7) === month);
      const metrics = [...slide.querySelectorAll(".cc-metric")];
      const definitions = [
        { key: "purchases", label: "Purchases", items: monthItems.filter(isPurchase), amount: monthItems.filter(isPurchase).reduce((sum, tx) => sum + Number(tx.amount || 0), 0), hint: `Purchases dated in ${month}` },
        { key: "payments", label: "Bills paid", items: monthItems.filter((tx) => tx.type === "cardPayment"), amount: monthItems.filter((tx) => tx.type === "cardPayment").reduce((sum, tx) => sum + Number(tx.amount || 0), 0), hint: `Bill payments made in ${month}` },
        { key: "rewards", label: "Cashback / credits", items: monthItems.filter((tx) => tx.type === "cardReward"), amount: monthItems.filter((tx) => tx.type === "cardReward").reduce((sum, tx) => sum + Number(tx.amount || 0), 0), hint: `Cashback and reward credits dated in ${month}` },
        { key: "outstanding", label: "Outstanding statement amount", ...outstandingForCard(transactions, cardKey, month), hint: `Statement period associated with ${month}` }
      ];

      metrics.forEach((metric, metricIndex) => {
        const def = definitions[metricIndex];
        if (!def) return;
        metric.classList.add("bs-card-metric-trigger");
        metric.dataset.bsCardMetric = def.key;
        metric.setAttribute("role", "button");
        metric.setAttribute("tabindex", "0");
        metric.setAttribute("aria-label", `${def.label}: ${money(def.amount)}. Open related transactions.`);
        const span = metric.querySelector("span");
        const strong = metric.querySelector("strong");
        if (span) span.textContent = def.label;
        if (strong) strong.textContent = money(def.amount);
      });

      let count = slide.querySelector(".bs-card-count");
      if (!count) {
        count = document.createElement("div");
        count.className = "bs-card-count";
        slide.appendChild(count);
      }
      count.textContent = `All-time activity: ${cardItems.length} entr${cardItems.length === 1 ? "y" : "ies"}`;

      let actions = slide.querySelector(".bs-card-remove-row");
      if (!actions) {
        actions = document.createElement("div");
        actions.className = "bs-card-remove-row";
        actions.innerHTML = `<button type="button" class="bs-card-remove" data-bs-remove-card="1">Remove card</button>`;
        slide.appendChild(actions);
      }
    });

    const allArchivedNames = [...archived].map((key) => {
      const tx = transactions.find((item) => belongsTo(item, key));
      return { key, name: clean(tx?.account) || key };
    });
    const existingArchive = summary.querySelector(".bs-card-archive");
    if (existingArchive) existingArchive.remove();
    if (allArchivedNames.length) {
      const archive = document.createElement("div");
      archive.className = "bs-card-archive";
      archive.innerHTML = `<h3>Archived cards</h3>${allArchivedNames.map((item) => `<div class="bs-card-archive-row"><span>${esc(item.name)}</span><button type="button" class="secondary smallbtn" data-bs-restore-card="${esc(item.key)}">Restore</button></div>`).join("")}`;
      summary.appendChild(archive);
    }

    const track = summary.querySelector(".card-carousel-track");
    const position = $("cardCarouselPosition");
    if (position) {
      if (visibleNames.length) position.textContent = `1 of ${visibleNames.length} active cards`;
      else position.textContent = "No active cards";
    }
    const carouselFooter = summary.querySelector(".card-carousel-footer");
    if (carouselFooter) carouselFooter.hidden = archived.size > 0;
    if (track) {
      track.scrollLeft = 0;
      track.setAttribute("aria-label", `${visibleNames.length} active credit cards. Scroll horizontally to browse.`);
    }
    if (slides.length && !visibleNames.length) {
      let empty = summary.querySelector(".bs-all-cards-archived");
      if (!empty) {
        empty = document.createElement("div");
        empty.className = "bs-all-cards-archived bs-card-empty";
        empty.textContent = "All cards are currently archived. Restore a card below to show it here. Your transaction history is unchanged.";
        summary.appendChild(empty);
      }
    } else {
      summary.querySelector(".bs-all-cards-archived")?.remove();
    }
  }

  function handleSummaryClick(event) {
    const removeButton = event.target.closest("[data-bs-remove-card]");
    if (removeButton) {
      const slide = removeButton.closest(".card-carousel-slide");
      const name = clean(slide?.querySelector("h3")?.textContent);
      archiveCard(name);
      return;
    }
    const restoreButton = event.target.closest("[data-bs-restore-card]");
    if (restoreButton) { restoreCard(restoreButton.dataset.bsRestoreCard); return; }
    const metric = event.target.closest("[data-bs-card-metric]");
    if (!metric) return;
    const slide = metric.closest(".card-carousel-slide");
    const cardName = clean(slide?.querySelector("h3")?.textContent);
    const metricKey = metric.dataset.bsCardMetric;
    const cardKey = keyOf(cardName);
    const txs = readTransactions().filter((tx) => belongsTo(tx, cardKey));
    const month = selectedMonth();
    let details = [];
    let title = "";
    let hint = "";
    if (metricKey === "purchases") {
      details = txs.filter((tx) => isPurchase(tx) && String(tx.date || "").slice(0, 7) === month);
      title = "Purchases"; hint = `Purchases dated in ${month}`;
    } else if (metricKey === "payments") {
      details = txs.filter((tx) => tx.type === "cardPayment" && String(tx.date || "").slice(0, 7) === month);
      title = "Bills paid"; hint = `Bill payments made in ${month}`;
    } else if (metricKey === "rewards") {
      details = txs.filter((tx) => tx.type === "cardReward" && String(tx.date || "").slice(0, 7) === month);
      title = "Cashback / credits"; hint = `Cashback and reward credits dated in ${month}`;
    } else if (metricKey === "outstanding") {
      const result = outstandingForCard(readTransactions(), cardKey, month);
      details = result.transactions; title = "Outstanding statement amount"; hint = `Statement purchases and recorded bill payments associated with ${month}. Outstanding is floored at ₹0.`;
    }
    openDetails(cardName, title, details, hint);
  }

  function handleSummaryKeydown(event) {
    if ((event.key === "Enter" || event.key === " ") && event.target.closest("[data-bs-card-metric]")) {
      event.preventDefault(); event.target.closest("[data-bs-card-metric]").click();
    }
  }

  function init() {
    addStyles();
    ensureModal();
    const summary = $("cardSummary");
    if (!summary || summary.dataset.bsEnhanced === "1") return;
    summary.dataset.bsEnhanced = "1";
    summary.addEventListener("click", handleSummaryClick);
    summary.addEventListener("keydown", handleSummaryKeydown);
    let lastSlideNodes = [...summary.querySelectorAll(".card-carousel-slide")];
    const observer = new MutationObserver(() => {
      // The app rebuilds the card slides on each render. Ignore DOM changes made
      // by this enhancement (archive rows, helper labels and buttons) to avoid
      // observer feedback loops.
      const currentSlideNodes = [...summary.querySelectorAll(".card-carousel-slide")];
      const changed = currentSlideNodes.length !== lastSlideNodes.length ||
        currentSlideNodes.some((node, index) => node !== lastSlideNodes[index]);
      if (!changed) return;
      lastSlideNodes = currentSlideNodes;
      if (init.pending) cancelAnimationFrame(init.pending);
      init.pending = requestAnimationFrame(decorateCards);
    });
    observer.observe(summary, { childList: true, subtree: false });
    decorateCards();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
