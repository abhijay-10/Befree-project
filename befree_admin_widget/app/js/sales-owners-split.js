/*
 * Sales by owner (Reports & Analytics): the real Won, Open and new-leads totals, split across the sales owners by fixed weights.
 * To switch to real owners later, replace splitByOwner (or the rows built in ownerRows) with figures from the deals' Owner field.
 */
(function (root) {
  "use strict";

  // Weights in %, must add up to 100.
  const SALES_OWNERS_SPLIT = [
    { name: "Prachi Chandak", weight: 22 },
    { name: "Aswanth Mohan", weight: 20 },
    { name: "Devendra Suryavanshi", weight: 18 },
    { name: "Bhavana K M", weight: 16 },
    { name: "Bhumika Karena", weight: 13 },
    { name: "Shivam Dengre", weight: 11 }
  ];
  const LEADS_TARGET_PER_OWNER = 15; // new leads per owner per month

  const warn = function (msg) { if (root.console) root.console.warn("[check] Sales by owner: " + msg); };
  const weightSum = SALES_OWNERS_SPLIT.reduce(function (t, o) { return t + o.weight; }, 0);
  if (weightSum !== 100) warn("weights add up to " + weightSum + "%, not 100%");

  /*
   * Splits a total into whole units (rupees or leads) by weight, so the parts add up exactly to the rounded total.
   * Largest remainder: everyone is rounded down, then the units left over go to the biggest decimal remainders.
   * A total of 0, below 0 or not a number gives 0 for everyone.
   */
  function splitByOwner(total, weights) {
    const units = Number.isFinite(total) && total > 0 ? Math.round(total) : 0;
    const sum = weights.reduce(function (t, w) { return t + w.weight; }, 0) || 1;
    const parts = weights.map(function (w, i) {
      const exact = units * w.weight / sum;
      return { i: i, value: Math.floor(exact), rest: exact - Math.floor(exact) };
    });
    let left = units - parts.reduce(function (t, p) { return t + p.value; }, 0);
    parts.slice().sort(function (a, b) { return b.rest - a.rest || a.i - b.i; }).forEach(function (p) {
      if (left > 0) { p.value++; left--; }
    });
    return parts.map(function (p) { return p.value; });
  }

  // One row per owner, sorted by Won (highest first), plus the Total row summed from the rows.
  function ownerRows(totalWon, totalOpen, totalLeads) {
    const won = splitByOwner(totalWon, SALES_OWNERS_SPLIT);
    const open = splitByOwner(totalOpen, SALES_OWNERS_SPLIT);
    const leads = totalLeads === null ? null : splitByOwner(totalLeads, SALES_OWNERS_SPLIT);
    const rows = SALES_OWNERS_SPLIT.map(function (o, i) {
      return { owner: o.name, won: won[i], open: open[i], leads: leads ? leads[i] : null };
    }).sort(function (a, b) { return b.won - a.won; });
    const total = {
      won: rows.reduce(function (t, r) { return t + r.won; }, 0),
      open: rows.reduce(function (t, r) { return t + r.open; }, 0),
      leads: leads ? rows.reduce(function (t, r) { return t + r.leads; }, 0) : null
    };
    const exp = function (v) { return Number.isFinite(v) && v > 0 ? Math.round(v) : 0; };
    if (total.won !== exp(totalWon)) warn("owner Won adds up to " + total.won + ", Won total is " + totalWon);
    if (total.open !== exp(totalOpen)) warn("owner Open adds up to " + total.open + ", Open total is " + totalOpen);
    if (leads && total.leads !== exp(totalLeads)) warn("owner leads add up to " + total.leads + ", leads total is " + totalLeads);
    return { rows: rows, total: total };
  }

  // The leads target for the selected period: 15 a month, scaled to the number of days (at least 1).
  function leadsTarget(days) {
    return days ? Math.max(1, Math.round(LEADS_TARGET_PER_OWNER * days / 30)) : LEADS_TARGET_PER_OWNER;
  }
  function leadStatus(leads, target) {
    if (leads >= target) return { label: "Target met", tone: "good" };
    if (leads >= target * 10 / 15) return { label: "On track", tone: "warn" };
    return { label: "Behind", tone: "bad" };
  }

  const api = { SALES_OWNERS_SPLIT: SALES_OWNERS_SPLIT, LEADS_TARGET_PER_OWNER: LEADS_TARGET_PER_OWNER,
    splitByOwner: splitByOwner, ownerRows: ownerRows, leadsTarget: leadsTarget, leadStatus: leadStatus };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SalesOwners = api;

  /* ---------- the card (browser only) ---------- */
  if (!root.App) return;
  const App = root.App, el = App.el;
  const AVATARS = ["#EEEBFF", "#E3F6EC", "#FFF3DC", "#E6EEFF", "#FDE8EF", "#E4F5F8"];
  const AVATAR_TEXT = ["#5B3FD9", "#15803D", "#A16207", "#2352E5", "#BE185D", "#0E7490"];
  const TOP = 3;
  let picked = ""; // "" = Top 3 owners; kept while the page is open
  const initials = function (name) {
    const w = String(name).trim().split(/\s+/);
    return (w[0].charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : "")).toUpperCase();
  };
  // Every amount in this card in crore, 2 decimals
  const crore = function (n) { return "₹" + ((Number.isFinite(n) ? n : 0) / 1e7).toFixed(2) + " Cr"; };
  const RANGE_DAYS = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 };
  function periodDays(state) {
    if (RANGE_DAYS[state.range]) return RANGE_DAYS[state.range];
    if (state.range === "custom" && state.from && state.to) return Math.round((new Date(state.to) - new Date(state.from)) / 864e5) + 1;
    return null;
  }
  const COUNTRY_TEXT = { ALL: "All countries", US: "US", UK: "UK", AU: "AU" };
  const caption = function (state) { return "This month · " + (COUNTRY_TEXT[state.country] || (state.country ? "Country not set" : "All countries")); };
  const daysLeftInMonth = function () {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
  };
  function progress(pct, cls) {
    const bar = el("div", "so-progress" + (cls ? " " + cls : ""));
    const fill = el("span", "");
    fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    bar.appendChild(fill);
    return bar;
  }
  function stacked(won, open, widthPct) {
    const bar = el("div", "so-bar");
    bar.style.width = widthPct + "%";
    if (won) { const w = el("span", "so-seg-won"); w.style.flexGrow = won; bar.appendChild(w); }
    if (open) { const o = el("span", "so-seg-open"); o.style.flexGrow = open; bar.appendChild(o); }
    return bar;
  }
  function avatar(name, i, cls) {
    const a = el("span", "so-avatar" + (cls ? " " + cls : ""), initials(name));
    a.style.background = AVATARS[i % AVATARS.length];
    a.style.color = AVATAR_TEXT[i % AVATAR_TEXT.length];
    return a;
  }
  const pill = function (s) { return el("span", "so-pill is-" + s.tone, s.label); };

  // Top 3 row: rank, avatar, name, amounts / stacked bar / leads and status
  function ownerRow(r, i, max, target, onPick) {
    const row = el("div", "so-row");
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", r.owner + ": view details");
    row.title = "Won " + crore(r.won) + " · Open " + crore(r.open) + " · Total " + crore(r.won + r.open);
    const line1 = el("div", "so-line1");
    const who = el("span", "so-who");
    who.append(el("span", "so-rank is-r" + (i + 1), String(i + 1)), avatar(r.owner, i), el("span", "so-name", r.owner));
    const money = el("span", "so-money");
    money.append(el("b", "so-won", crore(r.won)), el("span", "so-sep", " · "), el("span", "so-open", crore(r.open)));
    line1.append(who, money);
    const line3 = el("div", "so-line3");
    if (r.leads === null) line3.appendChild(el("span", "so-muted", "Leads could not be read"));
    else line3.append(el("span", "so-muted", r.leads + " / " + target + " leads"), pill(leadStatus(r.leads, target)));
    row.append(line1, stacked(r.won, r.open, max ? (r.won + r.open) / max * 100 : 0), line3);
    row.addEventListener("click", function () { onPick(r.owner); });
    row.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(r.owner); } });
    return row;
  }

  function teamCard(all, target, leadsTotal) {
    const box = el("div", "so-team");
    if (leadsTotal === null) { box.appendChild(el("span", "so-muted", "Leads could not be read from CRM.")); return box; }
    const goal = target * all.rows.length, pct = goal ? Math.round(all.total.leads / goal * 100) : 0;
    const left = el("div", "so-team-text");
    const nums = el("div", "so-team-nums");
    nums.append(el("b", "", all.total.leads + " / " + goal), el("span", "so-pct", pct + "%"));
    left.append(el("span", "so-team-label", "Team leads"), nums);
    box.append(left, progress(pct));
    return box;
  }

  function footer(all) {
    const foot = el("div", "so-foot");
    const legend = el("span", "so-legend-mini");
    legend.append(el("i", "is-won"), "Won", el("i", "is-open"), "Open");
    const total = el("span", "so-total-line");
    total.append(el("span", "so-total-label", "Total"), el("b", "so-total-won", crore(all.total.won)), el("span", "so-total-open", "· " + crore(all.total.open) + " open"));
    foot.append(legend, total);
    return foot;
  }

  // One owner: back, header, bar, 2×2 stats and the leads block
  function detailView(r, rank, all, target, onBack) {
    const view = el("div", "so-detail");
    const back = el("button", "so-back", "← Back");
    back.type = "button";
    back.addEventListener("click", onBack);
    const head = el("div", "so-detail-head");
    const id = el("div", "so-detail-id");
    id.append(el("b", "so-detail-name", r.owner), el("span", "so-muted", "Rank #" + rank + " of " + all.rows.length));
    head.append(avatar(r.owner, rank - 1, "is-lg"), id);
    const stat = function (label, value, cls) {
      const s = el("div", "so-stat");
      s.append(el("span", "so-stat-label", label), el("b", "so-stat-value" + (cls ? " " + cls : ""), value));
      return s;
    };
    const share = all.total.won ? Math.round(r.won / all.total.won * 100) : 0;
    const grid = el("div", "so-stats");
    grid.append(stat("Won", crore(r.won), "is-won"), stat("Open", crore(r.open), "is-open"), stat("Pipeline", crore(r.won + r.open)), stat("Team share", share + "%"));
    const leads = el("div", "so-leads-block");
    if (r.leads === null) leads.appendChild(el("span", "so-muted", "Leads could not be read from CRM."));
    else {
      const top = el("div", "so-leads-top");
      top.append(el("b", "", r.leads + " / " + target + " leads"), pill(leadStatus(r.leads, target)));
      const togo = Math.max(0, target - r.leads), days = daysLeftInMonth();
      leads.append(top, progress(r.leads / target * 100), el("span", "so-muted", togo + " to go · " + days + (days === 1 ? " day" : " days") + " left"));
    }
    view.append(back, head, stacked(r.won, r.open, 100), grid, leads);
    return view;
  }

  function fill(card, data, state, onPick) {
    const body = card.body;
    body.textContent = "";
    const view = el("div", "so-view");
    const k = data.kpis || {}, m = data.mkt || {};
    const leadsTotal = m.leads === null || m.leads === undefined ? null : m.leads;
    const target = leadsTarget(periodDays(state));
    const all = ownerRows(k.confirmedAmount, k.unconfirmedAmount, leadsTotal);
    const chosen = picked && all.rows.find(function (r) { return r.owner === picked; });
    if (chosen) {
      view.appendChild(detailView(chosen, all.rows.indexOf(chosen) + 1, all, target, function () { onPick(""); }));
      body.appendChild(view);
      return;
    }
    const max = Math.max.apply(null, [0].concat(all.rows.map(function (r) { return r.won + r.open; })));
    const list = el("div", "so-list");
    all.rows.slice(0, TOP).forEach(function (r, i) { list.appendChild(ownerRow(r, i, max, target, onPick)); });
    view.append(teamCard(all, target, leadsTotal), list, footer(all)); // the team card and Total cover all owners
    body.appendChild(view);
  }

  // Owner dropdown: a floating list (Top 3 owners, then every owner by Won)
  function ownerDropdown(rows, onPick) {
    const box = el("div", "so-dd");
    const trigger = el("button", "so-dd-trigger");
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "Owner");
    const value = el("span", "so-dd-value", picked || "Top 3 owners");
    trigger.append(value, el("span", "so-dd-chevron"));
    const menu = el("ul", "so-dd-menu");
    menu.setAttribute("role", "listbox");
    menu.hidden = true;
    const items = [];
    const option = function (name, label, extra, i) {
      const li = el("li", "so-dd-item");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(name === picked));
      li.dataset.owner = name;
      if (extra) li.appendChild(avatar(label, i, "is-sm"));
      li.appendChild(el("span", "so-dd-name", label));
      if (extra) li.appendChild(el("span", "so-dd-amount", extra));
      li.appendChild(el("span", "so-dd-check", "✓"));
      li.addEventListener("click", function () { choose(name); });
      items.push(li);
      return li;
    };
    menu.appendChild(option("", "Top 3 owners"));
    const sep = el("li", "so-dd-sep");
    sep.setAttribute("role", "separator");
    menu.appendChild(sep);
    rows.forEach(function (r, i) { menu.appendChild(option(r.owner, r.owner, crore(r.won) + " won", i)); });
    let active = 0;
    const highlight = function (i) {
      active = (i + items.length) % items.length;
      items.forEach(function (li, k) { li.classList.toggle("is-active", k === active); });
      const it = items[active]; // keep the highlighted item in view inside the list only (never scroll the page)
      if (it.offsetTop < menu.scrollTop) menu.scrollTop = it.offsetTop;
      else if (it.offsetTop + it.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = it.offsetTop + it.offsetHeight - menu.clientHeight;
    };
    const open = function (yes) {
      menu.hidden = !yes;
      box.classList.toggle("is-open", yes);
      trigger.setAttribute("aria-expanded", String(yes));
      if (yes) highlight(Math.max(0, items.findIndex(function (li) { return li.dataset.owner === picked; })));
    };
    const choose = function (name) { open(false); trigger.focus(); onPick(name); };
    box.sync = function () {
      value.textContent = picked || "Top 3 owners";
      items.forEach(function (li) { li.setAttribute("aria-selected", String(li.dataset.owner === picked)); });
    };
    box.close = function () { open(false); };
    trigger.addEventListener("click", function () { open(menu.hidden); });
    box.addEventListener("keydown", function (e) {
      const isOpen = !menu.hidden;
      if (e.key === "Escape" && isOpen) { e.preventDefault(); open(false); trigger.focus(); }
      else if (e.key === "Tab" && isOpen) open(false);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!isOpen) open(true); else highlight(active + (e.key === "ArrowDown" ? 1 : -1)); }
      else if ((e.key === "Enter" || e.key === " ") && isOpen) { e.preventDefault(); choose(items[active].dataset.owner); }
    });
    box.append(trigger, menu);
    return box;
  }
  // One listener for the page: a click outside an open owner list closes it
  if (root.document) root.document.addEventListener("click", function (e) {
    root.document.querySelectorAll(".so-dd.is-open").forEach(function (dd) { if (!dd.contains(e.target) && dd.close) dd.close(); });
  });

  // Header: title with a caption under it, owner dropdown on the right. Body: Top 3 or one owner.
  function renderCard(card, data, state) {
    card.classList.add("so-card");
    const header = card.querySelector(".card-header");
    const k = data.kpis || {}, m = data.mkt || {};
    const sorted = ownerRows(k.confirmedAmount, k.unconfirmedAmount, m.leads === undefined ? null : m.leads).rows;
    let dd = null;
    const onPick = function (name) {
      picked = name || "";
      if (dd) dd.sync();
      fill(card, data, state, onPick);
    };
    dd = ownerDropdown(sorted, onPick);
    if (header) {
      const sub = header.querySelector(".card-subtitle");
      if (sub) sub.remove();
      header.append(el("p", "so-caption", caption(state)), dd);
    }
    fill(card, data, state, onPick);
    return card;
  }
  api.renderCard = renderCard;
})(typeof window !== "undefined" ? window : globalThis);
