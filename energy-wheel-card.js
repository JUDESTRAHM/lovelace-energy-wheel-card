/*!
 * Energy Wheel Card for Home Assistant
 * MIT License. Independent implementation; no code from other cards.
 * Solar, grid, home (and an optional battery) as a wheel of animated arrows, with power, energy and money views.
 */
const CARD_VERSION = "1.0.0";
// Reserved for a future optional supporter tier. Nothing is gated today.
const PRO_ENABLED = false;

const toFactor = (unit, kind) => {
  const u = String(unit || "").trim();
  if (kind === "power") return { mW: 0.001, W: 1, kW: 1000, MW: 1e6, GW: 1e9 }[u] ?? null;
  return { mWh: 0.001, Wh: 1, kWh: 1000, MWh: 1e6, GWh: 1e9 }[u] ?? null;
};
const BASE = { power: "W", energy: "Wh" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNum = (v) => v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v));
const isId = (s) => typeof s === "string" && /^[a-z_]+\.[A-Za-z0-9_]+$/.test(s);
const list = (v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]);
const VIEWS = ["power", "energy", "money"];
const DEFAULTS = {
  production_is_positive: true, charging_is_positive: true, color_icons: true, invert_grid_colors: false,
  initial_view: "power", initial_auto_toggle_view: false, auto_toggle_view_period: 10, energy_decimals: undefined,
  money_unit: "€", min_flow: 0,
};

/** Pure flow model. All numbers in one unit, >= 0. Solar feeds the home first, then the battery, then the grid. */
export function allocate({ solar = 0, imp = 0, exp = 0, chg = 0, dis = 0, home = null, totals = false }) {
  const S = Math.max(0, solar), I = Math.max(0, imp), E = Math.max(0, exp), C = Math.max(0, chg), Dd = Math.max(0, dis);
  const H = Math.max(0, home === null || home === undefined ? S + I + Dd - E - C : home);
  // totals = energy over a period: import and export can both happen, so export is taken from solar first.
  const sg0 = totals ? Math.min(S, E) : 0;
  const sh = Math.min(S - sg0, H);
  const sb = Math.min(S - sg0 - sh, C);
  const sg = totals ? sg0 : Math.min(S - sh - sb, E);
  const bh = Math.min(Dd, H - sh);
  const bg = Math.min(Dd - bh, Math.max(0, E - sg));
  const gh = Math.max(0, Math.min(I, H - sh - bh));
  const gb = Math.max(0, Math.min(I - gh, C - sb));
  return { home: H, sh, sb, sg, bh, bg, gh, gb };
}

const CSS = `
:host{display:block}
ha-card{overflow:hidden}
.wrap{padding:12px 14px 14px;color:var(--primary-text-color,#212121)}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.title{font-size:1.05em;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.auto{flex:none;border:0;background:none;color:var(--secondary-text-color,#727272);cursor:pointer;padding:4px 6px;border-radius:8px;font:inherit;font-size:.8em}
.auto[aria-pressed="true"]{color:var(--primary-color,#03a9f4)}
.stage{position:relative;width:100%;max-width:340px;margin:4px auto 0}
.stage svg{position:absolute;inset:0;width:100%;height:100%}
.line{stroke:var(--divider-color,#bdbdbd);stroke-width:.6;stroke-linecap:round;fill:none;opacity:.6}
.flow{stroke:var(--ew-active,#fdd835);stroke-width:1.1;stroke-linecap:round;fill:none;stroke-dasharray:2.4 2.6;animation:ew-dash 1s linear infinite}
.head-mark{fill:var(--ew-active,#fdd835)}
@keyframes ew-dash{to{stroke-dashoffset:-5}}
@media (prefers-reduced-motion:reduce){.flow{animation:none}}
.node{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:1px;min-width:64px;background:none;border:0;color:inherit;font:inherit;padding:4px;border-radius:12px;text-align:center}
button.node{cursor:pointer}
button.node:hover{background:var(--secondary-background-color,#eee)}
button.node:focus-visible,.unit:focus-visible,.auto:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
.node ha-icon{--mdc-icon-size:30px;color:var(--ew-color,var(--secondary-text-color,#727272))}
.node .v{font-size:1.15em;font-weight:500;color:var(--ew-color,inherit)}
.node .l{font-size:.72em;opacity:.65}
.node .soc{font-size:.72em;opacity:.8}
.av{position:absolute;transform:translate(-50%,-50%);font-size:.72em;padding:0 4px;border-radius:6px;background:var(--ha-card-background,var(--card-background-color,#fff));opacity:.95;white-space:nowrap}
.unit{position:absolute;transform:translate(-50%,-50%);min-width:44px;font:inherit;font-size:1.05em;font-weight:500;color:inherit;background:var(--ha-card-background,var(--card-background-color,#fff));border:1px solid var(--divider-color,#ccc);border-radius:18px;padding:4px 10px;cursor:default}
.unit.multi{cursor:pointer}
.unit.multi:hover{border-color:var(--primary-color,#03a9f4)}
.warn{font-size:.75em;opacity:.7;text-align:center;margin-top:6px}
`;

export class EnergyWheelCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cfg = null;
    this._hass = null;
    this._sig = null;
    this._view = "power";
    this._auto = false;
    this._timer = null;
    this.shadowRoot.addEventListener("click", (e) => this._click(e));
  }

  static getConfigElement() { return document.createElement("energy-wheel-card-editor"); }
  static getStubConfig() { return { solar_power_entity: "sensor.solar_power", grid_power_entity: "sensor.grid_power" }; }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 6, min_columns: 4, rows: 4, min_rows: 3 }; }

  setConfig(config) {
    if (!config || typeof config !== "object" || Array.isArray(config)) throw new Error("Energy Wheel Card: invalid configuration");
    const c = { ...DEFAULTS, ...config };
    const ids = (k) => list(c[k]);
    const entityKeys = ["solar_power_entity", "solar_energy_entity", "grid_power_entity", "grid_power_consumption_entity", "grid_power_production_entity",
      "grid_energy_entity", "grid_energy_consumption_entity", "grid_energy_production_entity", "home_power_entity", "home_energy_entity", "battery_power_entity", "battery_soc_entity"];
    for (const k of entityKeys) for (const id of ids(k)) if (!isId(id)) throw new Error(`Energy Wheel Card: "${k}" must be an entity id (like sensor.name)`);
    if (!ids("solar_power_entity").length) throw new Error("Energy Wheel Card: solar_power_entity is required");
    const hasGrid = c.grid_power_entity || (c.grid_power_consumption_entity && c.grid_power_production_entity);
    if (!hasGrid) throw new Error("Energy Wheel Card: set grid_power_entity, or both grid_power_consumption_entity and grid_power_production_entity");
    if (c.initial_view && !VIEWS.includes(c.initial_view)) throw new Error('Energy Wheel Card: initial_view must be "power", "energy" or "money"');
    for (const k of ["power_decimals", "energy_decimals", "money_decimals"]) if (c[k] !== undefined && !(Number.isInteger(c[k]) && c[k] >= 0 && c[k] <= 6)) throw new Error(`Energy Wheel Card: ${k} must be a whole number from 0 to 6`);
    for (const k of ["energy_consumption_rate", "energy_production_rate"]) if (c[k] !== undefined && !(isNum(c[k]) || isId(c[k]))) throw new Error(`Energy Wheel Card: ${k} must be a number or an entity id`);
    if (!isNum(c.auto_toggle_view_period) || Number(c.auto_toggle_view_period) < 1) throw new Error("Energy Wheel Card: auto_toggle_view_period must be 1 or more seconds");
    this._cfg = c;
    this._sig = null;
    this._view = c.initial_view;
    this._auto = !!c.initial_auto_toggle_view;
    this._restartTimer();
    this._render();
  }

  set hass(h) {
    this._hass = h;
    const sig = this._signature();
    if (sig === this._sig) return; // unrelated entity changed: leave the DOM alone
    this._sig = sig;
    this._render();
  }
  get hass() { return this._hass; }

  connectedCallback() { this._restartTimer(); }
  disconnectedCallback() { clearInterval(this._timer); this._timer = null; }

  _used() {
    const c = this._cfg; if (!c) return [];
    const keys = ["solar_power_entity", "solar_energy_entity", "grid_power_entity", "grid_power_consumption_entity", "grid_power_production_entity",
      "grid_energy_entity", "grid_energy_consumption_entity", "grid_energy_production_entity", "home_power_entity", "home_energy_entity", "battery_power_entity", "battery_soc_entity"];
    const out = [];
    for (const k of keys) out.push(...list(c[k]));
    for (const k of ["energy_consumption_rate", "energy_production_rate"]) if (isId(c[k])) out.push(c[k]);
    return out;
  }
  _signature() {
    if (!this._hass || !this._cfg) return "";
    const st = this._hass.states || {};
    return JSON.stringify([this._hass.language, this._used().map((id) => { const s = st[id]; return s ? [s.state, s.attributes?.unit_of_measurement, s.attributes?.icon] : null; })]);
  }

  _restartTimer() {
    clearInterval(this._timer); this._timer = null;
    if (this._auto && this.isConnected && this._views().length > 1) {
      this._timer = setInterval(() => this._next(), Math.max(1, Number(this._cfg.auto_toggle_view_period)) * 1000);
    }
  }
  _views() {
    const c = this._cfg; if (!c) return ["power"];
    const v = ["power"];
    const gridE = (c.grid_energy_consumption_entity && c.grid_energy_production_entity) || (c.grid_energy_entity && c.home_energy_entity);
    if (list(c.solar_energy_entity).length && gridE) {
      v.push("energy");
      if (c.energy_consumption_rate !== undefined) v.push("money");
    }
    return v;
  }
  _next() {
    const v = this._views();
    this._view = v[(Math.max(0, v.indexOf(this._view)) + 1) % v.length];
    this._render();
  }
  _click(e) {
    const t = e.target.closest?.("[data-act]"); if (!t) return;
    const act = t.dataset.act;
    if (act === "unit") { if (this._views().length > 1) this._next(); }
    else if (act === "auto") { this._auto = !this._auto; this._restartTimer(); this._render(); }
    else if (act === "info" && t.dataset.entity) {
      this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: t.dataset.entity }, bubbles: true, composed: true }));
    }
  }

  // ---- data ----
  _read(id, kind) {
    const s = this._hass?.states?.[id];
    if (!s || !isNum(s.state)) return { ok: false, v: 0, unit: s?.attributes?.unit_of_measurement, icon: s?.attributes?.icon };
    const f = toFactor(s.attributes?.unit_of_measurement, kind) ?? 1;
    return { ok: true, v: Number(s.state) * f, unit: s.attributes?.unit_of_measurement, icon: s.attributes?.icon };
  }
  _sum(ids, kind) {
    const r = list(ids).map((id) => this._read(id, kind));
    return { ok: r.length > 0 && r.every((x) => x.ok), v: r.reduce((a, x) => a + x.v, 0), icon: r[0]?.icon, unit: r[0]?.unit };
  }
  _rate(k) {
    const x = this._cfg[k];
    if (x === undefined) return null;
    if (isId(x)) { const s = this._hass?.states?.[x]; return s && isNum(s.state) ? Number(s.state) : null; }
    return Number(x);
  }
  _unitFor(kind) {
    const c = this._cfg;
    const opt = c[`${kind}_unit`];
    if (opt && opt !== "auto" && toFactor(opt, kind)) return opt;
    const first = list(c[`solar_${kind}_entity`])[0];
    const u = first && this._hass?.states?.[first]?.attributes?.unit_of_measurement;
    return toFactor(u, kind) ? u : BASE[kind];
  }

  _model(view) {
    const c = this._cfg, pos = c.production_is_positive !== false;
    const model = { view, nodes: {}, flows: null, unit: "", problems: false };
    if (view === "power") {
      const unit = this._unitFor("power"); const div = toFactor(unit, "power");
      const sol = this._sum(c.solar_power_entity, "power");
      let imp = 0, exp = 0, gridOk = true, gridIcon;
      if (c.grid_power_entity) {
        const g = this._read(c.grid_power_entity, "power"); gridOk = g.ok; gridIcon = g.icon;
        const net = pos ? g.v : -g.v; // + means exporting
        exp = Math.max(0, net); imp = Math.max(0, -net);
      } else {
        const a = this._read(c.grid_power_consumption_entity, "power"), b = this._read(c.grid_power_production_entity, "power");
        gridOk = a.ok && b.ok; imp = Math.max(0, a.v); exp = Math.max(0, b.v); gridIcon = a.icon;
      }
      let chg = 0, dis = 0, soc = null, batOk = true;
      const hasBat = !!c.battery_power_entity;
      if (hasBat) {
        const b = this._read(c.battery_power_entity, "power"); batOk = b.ok;
        const net = c.charging_is_positive === false ? -b.v : b.v;
        chg = Math.max(0, net); dis = Math.max(0, -net);
        if (c.battery_soc_entity) { const s = this._read(c.battery_soc_entity, "energy"); soc = s.ok ? Number(this._hass.states[c.battery_soc_entity].state) : null; }
      }
      const homeE = c.home_power_entity ? this._read(c.home_power_entity, "power") : null;
      const a = allocate({ solar: sol.v, imp, exp, chg, dis, home: homeE && homeE.ok ? homeE.v : null });
      model.unit = unit; model.problems = !sol.ok || !gridOk || !batOk;
      const d = div; model.flows = { sh: a.sh / d, sg: a.sg / d, sb: a.sb / d, gh: a.gh / d, gb: a.gb / d, bh: a.bh / d, bg: a.bg / d };
      model.nodes = {
        solar: { v: sol.v / div, kind: "p", dir: sol.v > 0 ? "prod" : "idle", entity: list(c.solar_power_entity)[0], icon: sol.icon, ok: sol.ok },
        grid: { v: Math.abs(exp - imp) / div, kind: "p", dir: exp > imp ? "prod" : imp > exp ? "cons" : "idle", entity: c.grid_power_entity || c.grid_power_consumption_entity, icon: gridIcon, ok: gridOk },
        home: { v: a.home / div, kind: "p", dir: a.home > 0 ? "cons" : "idle", entity: c.home_power_entity, icon: homeE?.icon, ok: true },
      };
      if (hasBat) model.nodes.battery = { v: Math.abs(chg - dis) / div, kind: "p", dir: chg > dis ? "cons" : dis > chg ? "prod" : "idle", entity: c.battery_power_entity, soc, ok: batOk, icon: this._read(c.battery_power_entity, "power").icon };
      model.div = div;
      return model;
    }
    // energy + money
    const unit = this._unitFor("energy"); const div = toFactor(unit, "energy");
    const sol = this._sum(c.solar_energy_entity, "energy");
    let imp = 0, exp = 0, home = null, flows = true, gridNet = null, ok = sol.ok, gridIcon;
    if (c.grid_energy_consumption_entity && c.grid_energy_production_entity) {
      const a = this._read(c.grid_energy_consumption_entity, "energy"), b = this._read(c.grid_energy_production_entity, "energy");
      ok = ok && a.ok && b.ok; imp = Math.max(0, a.v); exp = Math.max(0, b.v); gridIcon = a.icon;
      if (c.home_energy_entity) { const h = this._read(c.home_energy_entity, "energy"); if (h.ok) home = h.v; }
    } else {
      flows = false;
      const g = this._read(c.grid_energy_entity, "energy"), h = this._read(c.home_energy_entity, "energy");
      ok = ok && g.ok && h.ok; gridNet = c.production_is_positive === false ? -g.v : g.v; home = h.v; gridIcon = g.icon;
      exp = Math.max(0, gridNet); imp = Math.max(0, -gridNet);
    }
    const a = allocate({ solar: sol.v, imp, exp, home, totals: true });
    model.unit = unit; model.problems = !ok; model.div = div;
    const hIcon = c.home_energy_entity ? this._read(c.home_energy_entity, "energy").icon : undefined;
    if (view === "energy") {
      model.flows = flows ? { sh: a.sh / div, sg: a.sg / div, gh: a.gh / div } : null;
      model.nodes = {
        solar: { v: sol.v / div, kind: "e", dir: sol.v > 0 ? "prod" : "idle", entity: list(c.solar_energy_entity)[0], icon: sol.icon, ok: sol.ok },
        grid: { v: Math.abs(exp - imp) / div, kind: "e", dir: exp > imp ? "prod" : imp > exp ? "cons" : "idle", entity: c.grid_energy_consumption_entity || c.grid_energy_entity, icon: gridIcon, ok },
        home: { v: a.home / div, kind: "e", dir: a.home > 0 ? "cons" : "idle", entity: c.home_energy_entity, icon: hIcon, ok: true },
      };
      return model;
    }
    const cr = this._rate("energy_consumption_rate");
    const pr = this._rate("energy_production_rate") ?? cr;
    if (cr === null) { model.problems = true; }
    const rc = cr ?? 0, rp = pr ?? 0;
    const m = (x, r) => (x / div) * r;
    const gridCost = flows ? m(imp, rc) - m(exp, rp) : gridNet >= 0 ? -m(gridNet, rp) : m(-gridNet, rc);
    const solarVal = flows ? m(a.sh, rc) + m(a.sg, rp) : m(sol.v, rc);
    model.flows = flows ? { sh: m(a.sh, rc), sg: m(a.sg, rp), gh: m(a.gh, rc) } : null;
    model.nodes = {
      solar: { v: solarVal, kind: "m", dir: solarVal > 0 ? "prod" : "idle", entity: list(c.solar_energy_entity)[0], icon: sol.icon, ok: sol.ok },
      grid: { v: gridCost, kind: "m", signed: true, dir: gridCost > 0 ? "cons" : gridCost < 0 ? "prod" : "idle", entity: c.grid_energy_consumption_entity || c.grid_energy_entity, icon: gridIcon, ok },
      home: { v: m(a.home, rc), kind: "m", dir: a.home > 0 ? "cons" : "idle", entity: c.home_energy_entity, icon: hIcon, ok: true },
    };
    return model;
  }

  _fmt(n, kind, unitStr) {
    const c = this._cfg;
    let d;
    if (kind === "p") d = c.power_decimals ?? ({ W: 0, kW: 2, MW: 3, GW: 3, mW: 0 }[unitStr] ?? 0);
    else if (kind === "e") d = c.energy_decimals ?? ({ Wh: 0, mWh: 0 }[unitStr] ?? 3);
    else d = c.money_decimals ?? 2;
    const lang = this._hass?.language || "en";
    const abs = Math.abs(n);
    let s;
    try { s = new Intl.NumberFormat(lang, { minimumFractionDigits: d, maximumFractionDigits: d }).format(abs); } catch (_) { s = abs.toFixed(d); }
    return (n < 0 && Number(abs.toFixed(d)) !== 0 ? "−" : "") + s;
  }

  _render() {
    const c = this._cfg; if (!c) return;
    if (!this._views().includes(this._view)) this._view = "power";
    const hasHass = !!this._hass;
    const view = this._view;
    const title = c[`title_${view}`] ?? c.title;
    const bat = !!c.battery_power_entity && view === "power";
    const H = bat ? 92 : 70;
    const P = { solar: [50, 14], grid: [14, 52], home: [86, 52], battery: [50, H - 14] };
    const colCons = c.consuming_color || "var(--label-badge-yellow,#f4b400)";
    const colProd = c.producing_color || "var(--label-badge-green,#0da035)";
    const active = c.active_arrow_color || "var(--paper-item-icon-active-color,#fdd835)";
    const ids = ["solar", "grid", "home", "battery"];
    let body = "";
    if (!hasHass) body = `<div class="warn">Waiting for Home Assistant data</div>`;
    else {
      const m = this._model(view);
      const labels = { solar: c.solar_name || "Solar", grid: c.grid_name || "Grid", home: c.home_name || "Home", battery: c.battery_name || "Battery" };
      const defIcons = { solar: "mdi:weather-sunny", grid: "mdi:transmission-tower", home: "mdi:home", battery: "mdi:car-battery" };
      const lines = [["solar", "home"], ["solar", "grid"], ["grid", "home"]];
      if (bat) lines.push(["solar", "battery"], ["battery", "home"], ["grid", "battery"]);
      const R = 14; // keep arrows off the nodes
      const seg = (a, b) => { const [x1, y1] = P[a], [x2, y2] = P[b]; const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L; return { x1: x1 + ux * R, y1: y1 + uy * R, x2: x2 - ux * R, y2: y2 - uy * R, ux, uy }; };
      let svg = `<svg viewBox="0 0 100 ${H}" aria-hidden="true">`;
      for (const [a, b] of lines) { const s = seg(a, b); svg += `<line class="line" x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}"/>`; }
      const FL = [["sh", "solar", "home", 0.5], ["sg", "solar", "grid", 0.5], ["gh", "grid", "home", 0.5], ["sb", "solar", "battery", 0.78], ["bh", "battery", "home", 0.5], ["bg", "battery", "grid", 0.5], ["gb", "grid", "battery", 0.5]];
      let vals = "";
      const minFlow = Number(c.min_flow) || 0;
      for (const [key, from, to, at] of FL) {
        const f = m.flows?.[key]; if (!f || f <= minFlow || (!bat && (from === "battery" || to === "battery"))) continue;
        const s = seg(from, to);
        svg += `<line class="flow" x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" data-flow="${key}"/>`;
        const hx = s.x2, hy = s.y2, px = -s.uy, py = s.ux;
        svg += `<polygon class="head-mark" points="${(hx + s.ux * 1.2).toFixed(2)},${(hy + s.uy * 1.2).toFixed(2)} ${(hx - s.ux * 1.4 + px * 1.5).toFixed(2)},${(hy - s.uy * 1.4 + py * 1.5).toFixed(2)} ${(hx - s.ux * 1.4 - px * 1.5).toFixed(2)},${(hy - s.uy * 1.4 - py * 1.5).toFixed(2)}"/>`;
        const mx = P[from][0] + (P[to][0] - P[from][0]) * at, my = P[from][1] + (P[to][1] - P[from][1]) * at;
        vals += `<div class="av" data-av="${key}" style="left:${mx.toFixed(2)}%;top:${((my / H) * 100).toFixed(2)}%">${esc(this._fmt(f, m.view === "power" ? "p" : m.view === "energy" ? "e" : "m", m.unit))}</div>`;
      }
      svg += "</svg>";
      let nodes = "";
      for (const k of ids) {
        const n = m.nodes[k]; if (!n || (k === "battery" && !bat)) continue;
        let color = "";
        if (c.color_icons !== false && n.dir !== "idle") {
          let kind = n.dir;
          if (k === "grid" && c.invert_grid_colors) kind = kind === "prod" ? "cons" : "prod";
          color = kind === "prod" ? colProd : colCons;
        }
        const icon = c[`${k}_icon`] || n.icon || defIcons[k];
        const value = n.ok ? this._fmt(n.v, n.kind, m.unit) : "–";
        const tag = n.entity ? "button" : "div";
        const attrs = n.entity ? ` data-act="info" data-entity="${esc(n.entity)}" aria-label="${esc(labels[k])}: ${esc(value)} ${esc(m.unit)}"` : "";
        nodes += `<${tag} class="node" data-node="${k}"${attrs} style="left:${P[k][0]}%;top:${((P[k][1] / H) * 100).toFixed(2)}%;${color ? `--ew-color:${esc(color)}` : ""}"><ha-icon icon="${esc(icon)}"></ha-icon><span class="v">${esc(value)}</span>${k === "battery" && isNum(n.soc) ? `<span class="soc">${esc(Math.round(n.soc))}%</span>` : ""}<span class="l">${esc(labels[k])}</span></${tag}>`;
      }
      const multi = this._views().length > 1;
      const unitLabel = m.view === "money" ? c.money_unit : m.unit;
      const unitBtn = `<button class="unit${multi ? " multi" : ""}" data-act="unit" style="left:50%;top:${((36 / H) * 100).toFixed(2)}%" ${multi ? `aria-label="Switch view (now ${m.view})"` : "tabindex=\"-1\""}>${esc(unitLabel)}</button>`;
      body = `<div class="stage" style="aspect-ratio:100/${H}">${svg}${vals}${nodes}${unitBtn}</div>${m.problems ? `<div class="warn">Some sensors are unavailable or not numeric</div>` : ""}`;
    }
    const autoBtn = this._views().length > 1 ? `<button class="auto" data-act="auto" aria-pressed="${this._auto}" title="Switch views automatically">${this._auto ? "Auto: on" : "Auto: off"}</button>` : "";
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card><div class="wrap" style="--ew-active:${esc(active)}"><div class="head"><div class="title">${esc(title || "")}</div>${autoBtn}</div>${body}</div></ha-card>`;
  }
}

const SEL = (domain) => ({ entity: { filter: [{ domain: domain || "sensor" }] } });
const EDITOR_SCHEMA = [
  { name: "title", selector: { text: {} } },
  { name: "solar_power_entity", selector: { entity: { multiple: true, filter: [{ domain: "sensor" }] } } },
  { name: "grid_power_entity", selector: SEL() },
  { name: "battery_power_entity", selector: SEL() },
  { name: "battery_soc_entity", selector: SEL() },
  { name: "solar_energy_entity", selector: { entity: { multiple: true, filter: [{ domain: "sensor" }] } } },
  { name: "grid_energy_consumption_entity", selector: SEL() },
  { name: "grid_energy_production_entity", selector: SEL() },
  { name: "energy_consumption_rate", selector: { number: { mode: "box", step: 0.001 } } },
  { name: "energy_production_rate", selector: { number: { mode: "box", step: 0.001 } } },
  { name: "money_unit", selector: { text: {} } },
  { name: "production_is_positive", selector: { boolean: {} } },
  { name: "initial_view", selector: { select: { mode: "dropdown", options: [{ value: "power", label: "Power" }, { value: "energy", label: "Energy" }, { value: "money", label: "Money" }] } } },
];

export class EnergyWheelCardEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._render(); }
  set hass(h) { this._hass = h; if (this._form) this._form.hass = h; }
  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => (s.name || "").replace(/_/g, " ");
      this._form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const config = { ...(this._config || {}), ...(ev.detail.value || {}) }; // YAML-only options are kept
        for (const k of Object.keys(config)) if (config[k] === "" || config[k] === undefined || config[k] === null || (Array.isArray(config[k]) && !config[k].length)) delete config[k];
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = EDITOR_SCHEMA;
    this._form.data = { ...DEFAULTS, ...this._config };
  }
}

if (typeof customElements !== "undefined") {
  if (!customElements.get("energy-wheel-card")) customElements.define("energy-wheel-card", EnergyWheelCard);
  if (!customElements.get("energy-wheel-card-editor")) customElements.define("energy-wheel-card-editor", EnergyWheelCardEditor);
  window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === "energy-wheel-card")) {
    window.customCards.push({ type: "energy-wheel-card", name: "Energy Wheel Card", description: "Solar, grid, home and battery as a wheel of animated arrows, with power, energy and money views.", preview: false });
  }
  console.info(`%c ENERGY-WHEEL-CARD %c v${CARD_VERSION} `, "color:white;background:#0da035;font-weight:700", "color:#0da035;background:white");
}
