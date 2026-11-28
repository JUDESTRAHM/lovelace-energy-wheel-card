const s = (state, unit, extra = {}) => ({ state: String(state), attributes: { unit_of_measurement: unit, ...extra } });
export function mockHass(over = {}) {
  const hass = {
    language: "en",
    states: {
      "sensor.solar_w": s(3000, "W"),
      "sensor.solar_kw": s(3, "kW"),
      "sensor.solar_2_w": s(1000, "W"),
      "sensor.grid_net": s(-500, "W"),          // production_is_positive default: negative = importing
      "sensor.grid_imp": s(800, "W"),
      "sensor.grid_exp": s(0, "W"),
      "sensor.home_w": s(2500, "W"),
      "sensor.batt_w": s(500, "W"),             // charging
      "sensor.batt_soc": s(64, "%"),
      "sensor.solar_e": s(12.5, "kWh"),
      "sensor.grid_e_imp": s(4, "kWh"),
      "sensor.grid_e_exp": s(2, "kWh"),
      "sensor.grid_e_net": s(-1.5, "kWh"),
      "sensor.home_e": s(14.5, "kWh"),
      "sensor.price": s(0.3, "EUR/kWh"),
      "sensor.bad": { state: "unavailable", attributes: {} },
      "sensor.xss": s(100, "W", { icon: "mdi:x\"><img src=x onerror=alert(1)>" }),
    },
    ...over,
  };
  return hass;
}
