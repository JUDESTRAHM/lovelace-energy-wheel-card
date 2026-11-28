import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mockHass } from "./fixtures.mjs";

const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true, url: "http://localhost/" });
for (const k of ["window", "document", "HTMLElement", "customElements", "CustomEvent", "Event"]) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true });
}
const { allocate } = await import("../energy-wheel-card.js");
const tick = () => new Promise((r) => setTimeout(r, 0));
const base = { solar_power_entity: "sensor.solar_w", grid_power_entity: "sensor.grid_net" };
const energy = { ...base, solar_energy_entity: "sensor.solar_e", grid_energy_consumption_entity: "sensor.grid_e_imp", grid_energy_production_entity: "sensor.grid_e_exp" };
const made = [];
const make = async (config = base, hass = mockHass()) => {
  const el = document.createElement("energy-wheel-card");
  document.body.appendChild(el);
  el.setConfig(config);
  el.hass = hass;
  await tick();
  made.push(el);
  return el;
};
const q = (el, sel) => el.shadowRoot.querySelector(sel);
const qa = (el, sel) => [...el.shadowRoot.querySelectorAll(sel)];
const nv = (el, n) => q(el, `[data-node=${n}] .v`)?.textContent.trim();
const av = (el, k) => q(el, `[data-av=${k}]`)?.textContent.trim();

test("registers elements and the card picker entry", () => {
  assert.ok(customElements.get("energy-wheel-card"));
  assert.ok(customElements.get("energy-wheel-card-editor"));
  assert.ok(window.customCards.some((c) => c.type === "energy-wheel-card" && c.name));
});
test("rejects bad config", () => {
  const el = document.createElement("energy-wheel-card");
  assert.throws(() => el.setConfig(null));
  assert.throws(() => el.setConfig({}));
  assert.throws(() => el.setConfig({ solar_power_entity: "sensor.a" }));                 // no grid
  assert.throws(() => el.setConfig({ ...base, solar_power_entity: "nope" }));
  assert.throws(() => el.setConfig({ ...base, initial_view: "year" }));
  assert.throws(() => el.setConfig({ ...base, power_decimals: 1.5 }));
  assert.throws(() => el.setConfig({ ...base, energy_consumption_rate: "abc" }));
  assert.throws(() => el.setConfig({ ...base, auto_toggle_view_period: 0 }));
  el.setConfig({ solar_power_entity: "sensor.a", grid_power_consumption_entity: "sensor.b", grid_power_production_entity: "sensor.c" });
});
test("allocate: solar feeds home, then battery, then grid", () => {
  const a = allocate({ solar: 3000, imp: 0, exp: 500, chg: 500 });
  assert.equal(a.home, 2000); assert.equal(a.sh, 2000); assert.equal(a.sb, 500); assert.equal(a.sg, 500); assert.equal(a.gh, 0);
  const b = allocate({ solar: 0, imp: 1000, exp: 0, dis: 400 });
  assert.equal(b.home, 1400); assert.equal(b.bh, 400); assert.equal(b.gh, 1000);
  const c = allocate({ solar: 1000, imp: 0, exp: 1500, dis: 1500 });   // battery exports to grid
  assert.ok(c.sg + c.bg <= 1500);
  assert.equal(allocate({ solar: -5, imp: -5, exp: -5 }).home, 0);
});
test("power view: values, net grid import, calculated home", async () => {
  const el = await make();
  assert.equal(nv(el, "solar"), "3,000");
  assert.equal(nv(el, "grid"), "500");
  assert.equal(nv(el, "home"), "3,500");
  assert.equal(q(el, ".unit").textContent, "W");
  assert.equal(av(el, "sh"), "3,000");
  assert.equal(av(el, "gh"), "500");
  assert.equal(q(el, "[data-flow=sg]"), null);
  assert.equal(q(el, "[data-node=battery]"), null);
});
test("production_is_positive false flips grid sign", async () => {
  const el = await make({ ...base, production_is_positive: false });
  assert.equal(nv(el, "home"), "2,500");
  assert.ok(q(el, "[data-flow=sg]"));
  assert.equal(q(el, "[data-flow=gh]"), null);
});
test("separate import and export sensors", async () => {
  const el = await make({ solar_power_entity: "sensor.solar_w", grid_power_consumption_entity: "sensor.grid_imp", grid_power_production_entity: "sensor.grid_exp" });
  assert.equal(nv(el, "home"), "3,800");
  assert.equal(av(el, "gh"), "800");
});
test("mixed W and kW sensors are converted, display unit follows first solar sensor", async () => {
  const h = mockHass();
  const el = await make({ solar_power_entity: "sensor.solar_kw", grid_power_entity: "sensor.grid_net" }, h);
  assert.equal(q(el, ".unit").textContent, "kW");
  assert.equal(nv(el, "solar"), "3.00");
  assert.equal(nv(el, "grid"), "0.50");
  assert.equal(nv(el, "home"), "3.50");
  const el2 = await make({ ...base, power_unit: "kW", power_decimals: 1 });
  assert.equal(nv(el2, "solar"), "3.0");
});
test("several solar sensors are summed", async () => {
  const el = await make({ ...base, solar_power_entity: ["sensor.solar_w", "sensor.solar_2_w"] });
  assert.equal(nv(el, "solar"), "4,000");
});
test("home_power_entity is used for the home value", async () => {
  const el = await make({ ...base, home_power_entity: "sensor.home_w" });
  assert.equal(nv(el, "home"), "2,500");
});
test("battery: charge, soc, hidden without config, arrows", async () => {
  const h = mockHass(); h.states["sensor.grid_net"].state = "500"; // exporting 500
  const el = await make({ ...base, battery_power_entity: "sensor.batt_w", battery_soc_entity: "sensor.batt_soc" }, h);
  assert.equal(nv(el, "battery"), "500");
  assert.equal(q(el, "[data-node=battery] .soc").textContent, "64%");
  assert.ok(q(el, "[data-flow=sb]"));
  assert.equal(av(el, "sb"), "500");
  const el2 = await make({ ...base, battery_power_entity: "sensor.batt_w", charging_is_positive: false });
  assert.ok(q(el2, "[data-flow=bh]"));
  assert.equal(q(el2, "[data-flow=sb]"), null);
});
test("energy view with toggling, titles and decimals", async () => {
  const el = await make({ ...energy, title: "T", title_energy: "Energy today" });
  assert.equal(q(el, ".title").textContent, "T");
  q(el, ".unit").click(); await tick();
  assert.equal(q(el, ".title").textContent, "Energy today");
  assert.equal(q(el, ".unit").textContent, "kWh");
  assert.equal(nv(el, "solar"), "12.500");
  assert.equal(nv(el, "grid"), "2.000");
  assert.equal(nv(el, "home"), "14.500");
  assert.equal(av(el, "sh"), "10.500");
  const el2 = await make({ ...energy, energy_decimals: 1, initial_view: "energy" });
  assert.equal(nv(el2, "solar"), "12.5");
});
test("energy view with net sensors shows values without arrows", async () => {
  const el = await make({ ...base, solar_energy_entity: "sensor.solar_e", grid_energy_entity: "sensor.grid_e_net", home_energy_entity: "sensor.home_e", initial_view: "energy" });
  assert.equal(nv(el, "grid"), "1.500");
  assert.equal(nv(el, "home"), "14.500");
  assert.equal(qa(el, ".av").length, 0);
});
test("money view: costs, savings, rate from number or entity", async () => {
  const cfg = { ...energy, energy_consumption_rate: 0.3, energy_production_rate: 0.1, money_unit: "$", initial_view: "money", money_decimals: 2 };
  const el = await make(cfg);
  assert.equal(q(el, ".unit").textContent, "$");
  assert.equal(nv(el, "grid"), "1.00");               // 4*0.3 - 2*0.1
  assert.equal(nv(el, "home"), "4.35");               // 14.5*0.3
  assert.equal(nv(el, "solar"), "3.35");              // 10.5*0.3 + 2*0.1
  const el2 = await make({ ...cfg, energy_consumption_rate: "sensor.price", energy_production_rate: undefined });
  assert.equal(nv(el2, "home"), "4.35");
  const el3 = await make({ ...cfg, energy_consumption_rate: 0.1, energy_production_rate: 0.5 });
  assert.equal(nv(el3, "grid"), "\u22120.60");   // 4*0.1 - 2*0.5
});
test("views not configured are not reachable", async () => {
  const el = await make(base);
  assert.equal(q(el, ".auto"), null);
  q(el, ".unit").click(); await tick();
  assert.equal(q(el, ".unit").textContent, "W");
  const el2 = await make({ ...base, initial_view: "money" });
  assert.equal(q(el2, ".unit").textContent, "W");
});
test("auto toggle button and timer", async () => {
  const el = await make({ ...energy, auto_toggle_view_period: 1 });
  const btn = () => q(el, ".auto");
  assert.equal(btn().getAttribute("aria-pressed"), "false");
  btn().click(); await tick();
  assert.equal(btn().getAttribute("aria-pressed"), "true");
  assert.ok(el._timer);
  el.remove(); assert.equal(el._timer, null);
});
test("unavailable sensors do not crash and warn", async () => {
  const h = mockHass(); h.states["sensor.solar_w"] = h.states["sensor.bad"];
  const el = await make(base, h);
  assert.equal(nv(el, "solar"), "–");
  assert.match(q(el, ".warn").textContent, /unavailable/);
  const el2 = await make({ ...base, grid_power_entity: "sensor.missing" });
  assert.ok(q(el2, ".wrap"));
});
test("colors: producing and consuming, invert, custom, off", async () => {
  const el = await make({ ...base, producing_color: "#123456", consuming_color: "#654321" });
  assert.match(q(el, "[data-node=solar]").getAttribute("style"), /#123456/);
  assert.match(q(el, "[data-node=grid]").getAttribute("style"), /#654321/);
  const inv = await make({ ...base, invert_grid_colors: true, producing_color: "#123456", consuming_color: "#654321" });
  assert.match(q(inv, "[data-node=grid]").getAttribute("style"), /#123456/);
  const off = await make({ ...base, color_icons: false });
  assert.doesNotMatch(q(off, "[data-node=solar]").getAttribute("style"), /--ew-color/);
});
test("icons: user, entity and default; escaping", async () => {
  const h = mockHass(); h.states["sensor.grid_net"].attributes.icon = "mdi:flash";
  const el = await make({ ...base, home_icon: "mdi:home-assistant" }, h);
  assert.equal(q(el, "[data-node=solar] ha-icon").getAttribute("icon"), "mdi:weather-sunny");
  assert.equal(q(el, "[data-node=grid] ha-icon").getAttribute("icon"), "mdi:flash");
  assert.equal(q(el, "[data-node=home] ha-icon").getAttribute("icon"), "mdi:home-assistant");
  const x = await make({ ...base, solar_power_entity: "sensor.xss", title: "<b>hi</b>", solar_name: "<i>S</i>" }, h);
  assert.equal(qa(x, "img").length, 0);
  assert.equal(qa(x, "b").length, 0);
  assert.equal(qa(x, "i").length, 0);
});
test("tapping a node fires hass-more-info", async () => {
  const el = await make(base);
  let got; el.addEventListener("hass-more-info", (e) => (got = e.detail.entityId));
  q(el, "[data-node=solar]").click();
  assert.equal(got, "sensor.solar_w");
});
test("unrelated entity updates do not re-render; related ones do", async () => {
  const h = mockHass();
  const el = await make(base, h);
  const node = q(el, ".wrap");
  h.states["light.x"] = { state: "on", attributes: {} };
  el.hass = { ...h, states: { ...h.states } };
  assert.equal(q(el, ".wrap"), node);
  el.hass = { ...h, states: { ...h.states, "sensor.solar_w": { state: "100", attributes: { unit_of_measurement: "W" } } } };
  assert.equal(nv(el, "solar"), "100");
  assert.notEqual(q(el, ".wrap"), node);
});
test("min_flow hides small arrows; reduced motion rule exists", async () => {
  const el = await make({ ...base, min_flow: 600 });
  assert.equal(q(el, "[data-flow=gh]"), null);
  assert.ok(q(el, "[data-flow=sh]"));
  assert.match(q(el, "style").textContent, /prefers-reduced-motion/);
});
test("editor keeps YAML-only options and fires config-changed", async () => {
  const ed = document.createElement("energy-wheel-card-editor");
  document.body.appendChild(ed);
  ed.setConfig({ ...base, color_icons: false });
  const form = ed.querySelector("ha-form");
  assert.ok(form); assert.ok(Array.isArray(form.schema));
  let cfg; ed.addEventListener("config-changed", (e) => (cfg = e.detail.config));
  form.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { title: "Hi" } } }));
  assert.equal(cfg.title, "Hi"); assert.equal(cfg.color_icons, false); assert.equal(cfg.grid_power_entity, "sensor.grid_net");
});
