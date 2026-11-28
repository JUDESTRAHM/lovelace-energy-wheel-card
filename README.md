# Energy Wheel Card

A card for Home Assistant that shows solar, grid, home and (optionally) a battery as a wheel of animated arrows, with three views you can switch between: power now, energy for a period, and what it costs or saves. No dependencies, one JavaScript file, a visual editor included.

Arrows only appear where energy is actually flowing, and each one can carry its own number. Solar is assumed to feed the home first, then the battery, then the grid.

![Energy Wheel Card](https://raw.githubusercontent.com/JUDESTRAHM/lovelace-energy-wheel-card/main/screenshot.png)

_The screenshot is rendered from a mocked `hass` object in a test page (see `test/`). This card has not been tested against a real solar installation or a real Home Assistant install yet; please report anything that differs._

## Install

HACS: open HACS, search for "Energy Wheel Card" under Frontend, download, reload the browser.

Manual: copy `energy-wheel-card.js` to `config/www/`, then add a dashboard resource `/local/energy-wheel-card.js` of type `JavaScript module`.

## Use

Add the card from the card picker ("Energy Wheel Card") or in YAML. The smallest useful config:

```yaml
type: custom:energy-wheel-card
solar_power_entity: sensor.solar_power
grid_power_entity: sensor.grid_power
```

Everything works from YAML; the visual editor covers the common options and keeps the rest.

A fuller example with a battery, an energy view and a money view:

```yaml
type: custom:energy-wheel-card
title_power: Power now
title_energy: Energy today
title_money: Costs today
solar_power_entity: sensor.solar_power
grid_power_entity: sensor.grid_power
production_is_positive: true      # positive grid value = exporting
battery_power_entity: sensor.battery_power
battery_soc_entity: sensor.battery_level
solar_energy_entity: sensor.solar_energy_today
grid_energy_consumption_entity: sensor.grid_import_today
grid_energy_production_entity: sensor.grid_export_today
energy_consumption_rate: sensor.electricity_price   # a number or an entity
energy_production_rate: 0.08
money_unit: "$"
initial_auto_toggle_view: true
auto_toggle_view_period: 8
```

The unit in the middle switches views; the "Auto" button in the corner cycles them. Tapping a value opens that entity's more-info dialog.

### The three views

| View | Needs | Shows |
| --- | --- | --- |
| Power | `solar_power_entity` and a grid sensor (or an import/export pair) | live power; arrows with values; optional battery |
| Energy | `solar_energy_entity` plus either `grid_energy_consumption_entity` + `grid_energy_production_entity`, or `grid_energy_entity` + `home_energy_entity` | energy for whatever period your sensors cover (day, month...) |
| Money | the Energy view plus `energy_consumption_rate` | grid = bought minus sold (negative means you earned), solar = what it saved plus what it earned, home = consumption at the buying rate |

Views you have not configured are simply not offered. Home power is calculated (solar plus grid import, minus export, minus battery charging) unless you give `home_power_entity` / `home_energy_entity`. In the Energy view, battery flows are not tracked. With only net grid and home energy sensors the Energy and Money views show values but no arrows, because a net number hides the direction of flow.

### Options

| Option | Default | Notes |
| --- | --- | --- |
| `solar_power_entity` | required | one entity id or a list; a list is summed |
| `grid_power_entity` | | net grid power. Or use the next two |
| `grid_power_consumption_entity`, `grid_power_production_entity` | | separate import and export sensors |
| `production_is_positive` | `true` | polarity of the net grid sensors (`grid_power_entity`, `grid_energy_entity`) |
| `home_power_entity` | calculated | use a real home sensor for the home value |
| `battery_power_entity`, `battery_soc_entity` | | battery power and its percentage |
| `charging_is_positive` | `true` | polarity of the battery sensor |
| `solar_energy_entity` | | one id or a list |
| `grid_energy_consumption_entity`, `grid_energy_production_entity` | | grid import and export energy |
| `grid_energy_entity`, `home_energy_entity` | | net grid energy and home energy, when you have no separate sensors |
| `energy_consumption_rate`, `energy_production_rate` | | price per energy unit, a number or an entity id; production defaults to the consumption rate |
| `money_unit` | `€` | shown in the middle of the Money view |
| `title`, `title_power`, `title_energy`, `title_money` | none | per-view titles override `title` |
| `power_unit`, `energy_unit` | automatic | `W`, `kW`, `MW` / `Wh`, `kWh`, `MWh`; automatic = the unit of the first solar sensor. Sensors are converted, so W and kW can be mixed |
| `power_decimals`, `energy_decimals`, `money_decimals` | 0 (W) or 2 (kW); 0 (Wh) or 3; 2 | |
| `min_flow` | `0` | hide arrows at or below this value (in the displayed unit) |
| `initial_view` | `power` | `power`, `energy` or `money` |
| `initial_auto_toggle_view`, `auto_toggle_view_period` | `false`, `10` | automatic view switching, in seconds |
| `color_icons`, `consuming_color`, `producing_color`, `invert_grid_colors`, `active_arrow_color` | on, theme yellow, theme green, off, theme | any CSS colors |
| `solar_icon`, `grid_icon`, `home_icon`, `battery_icon` | sensor icon or default | mdi icons |
| `solar_name`, `grid_name`, `home_name`, `battery_name` | Solar, Grid, Home, Battery | labels |

Arrows stop animating if the browser asks for reduced motion.

## Example dashboard

A small sample view you can paste into the raw configuration editor (replace the placeholder entity ids with your own):

```yaml
max_columns: 1
sections:
  - type: grid
    cards:
      - type: custom:energy-wheel-card
        title: Energy
        solar_power_entity: sensor.solar_power
        grid_power_entity: sensor.grid_power
        solar_energy_entity: sensor.solar_energy_today
        grid_energy_consumption_entity: sensor.grid_import_today
        grid_energy_production_entity: sensor.grid_export_today
        energy_consumption_rate: 0.25
      - type: grid
        columns: 2
        square: false
        cards:
          - type: tile
            entity: sensor.solar_power
          - type: tile
            entity: sensor.grid_power
          - type: tile
            entity: climate.thermostat
          - type: tile
            entity: switch.ev_charger
```

8 more ready-made views (living room, bedroom, kitchen, cameras, security, energy, mobile) are in the Home Dashboard Layout Pack ($9): https://dashpack.judestrahm.workers.dev/

Free dashboard guides with copy-paste YAML: https://dashpack.judestrahm.workers.dev/guides/ Related guide: https://dashpack.judestrahm.workers.dev/guides/home-assistant-energy-dashboard-card/

## Coming from `custom:power-wheel-card`

That card (`gurbyz/power-wheel-card`) has not been updated since 2022. Its open issues include a battery icon that shows twice (#81), a home value that is calculated even when you give a home sensor (#80), no second solar sensor (#78) and no entity for the price (#88). This card is an independent rewrite that keeps the same option names for the common settings, so most configs work after changing the card type:

1. Change `type: custom:power-wheel-card` to `type: custom:energy-wheel-card`.
2. Remove the old resource (or uninstall it in HACS) and install this one.
3. Check the options below, then the layout: it is a similar but not pixel-identical design (battery gets its own slot at the bottom).

| Old option | Here |
| --- | --- |
| `solar_power_entity`, `grid_power_entity`, `grid_power_consumption_entity`, `grid_power_production_entity`, `production_is_positive` | same |
| `solar_energy_entity`, `grid_energy_consumption_entity`, `grid_energy_production_entity`, `grid_energy_entity`, `home_energy_entity` | same |
| `energy_consumption_rate`, `energy_production_rate`, `money_unit` | same; the rates may now also be an entity id |
| `title`, `title_power`, `title_energy`, `title_money` | same |
| `power_decimals`, `energy_decimals`, `money_decimals` | same; default depends on the unit |
| `initial_view`, `initial_auto_toggle_view`, `auto_toggle_view_period` | same |
| `color_icons`, `consuming_color`, `producing_color`, `invert_grid_colors`, `active_arrow_color` | same |
| `solar_icon`, `grid_icon`, `home_icon` | same |
| `battery_power_entity`, `battery_soc_entity`, `charging_is_positive`, `battery_icon` | same, no longer marked beta |
| `home_power_entity`, `home_energy_entity` (used for the icon only) | now also the value shown for home; remove them if you want the calculated value |
| `debug` | not needed, ignored |
| `style` (card-mod) | use card-mod's own `card_mod:` on the card; the inner class names differ |
| _(none)_ | new: `power_unit`, `energy_unit` (mixed W and kW sensors work), a list for `solar_*_entity`, `min_flow`, `*_name`, `hass-more-info` on tap |

The money view's numbers are defined as described above; compare them with your old card before relying on them.

This project is not affiliated with the author of that card.

## More cards by the same author

- [activity-feed-card](https://github.com/JUDESTRAHM/activity-feed-card): Activity feed card for Home Assistant: entity changes, calendar events and notifications in one timeline (maintained replacement for home-feed-card) (in HACS default)
- [lovelace-room-banner-card](https://github.com/JUDESTRAHM/lovelace-room-banner-card): Home Assistant Lovelace card: a linkable room banner with a heading and live entity glances. Dependency-free, with a visual editor (in HACS default)
- [lovelace-glance-weather-card](https://github.com/JUDESTRAHM/lovelace-glance-weather-card): A compact Home Assistant weather card: condition, temperature, high/low and a few details, with a visual editor (in HACS default)
- [lovelace-round-sensor-card](https://github.com/JUDESTRAHM/lovelace-round-sensor-card): Circular gauge card for Home Assistant: one sensor as a ring with color stops. Maintained replacement for circle-sensor-card (in HACS default)
- [lovelace-camera-wall-card](https://github.com/JUDESTRAHM/lovelace-camera-wall-card): Lovelace camera card: one big camera plus thumbnails, jumps to the camera with motion. Visual editor, no dependencies (in HACS default)
- [lovelace-board-monitor-card](https://github.com/JUDESTRAHM/lovelace-board-monitor-card): Status card for single-board computers reporting over MQTT: temperature, CPU, memory, disk, OS, updates (in HACS default)
- [lovelace-entity-panel-card](https://github.com/JUDESTRAHM/lovelace-entity-panel-card): Shows the controls of an entity's more-info dialog inline as a Home Assistant card (in HACS default)
- [lovelace-zha-device-table-card](https://github.com/JUDESTRAHM/lovelace-zha-device-table-card): Sortable table of ZHA (Zigbee) devices with LQI, RSSI, availability and last seen for Home Assistant dashboards (in HACS default)
- [lovelace-desk-height-card](https://github.com/JUDESTRAHM/lovelace-desk-height-card): Sit/stand desk card for Home Assistant: live height, animated desk drawing, up/down/stop and height presets. Replaces the unmaintained linak-desk-card (in HACS default)
- [lovelace-light-controls-row](https://github.com/JUDESTRAHM/lovelace-light-controls-row): Home Assistant entities-card row for lights: toggle, brightness, color temperature, color sliders, picker and buttons (HACS custom repository; default listing pending)
- [lovelace-media-shelf-card](https://github.com/JUDESTRAHM/lovelace-media-shelf-card): Home Assistant card: browse playlists or albums of a media player as a cover grid, pick the speaker, tap to play (HACS custom repository; default listing pending)
- [lovelace-light-popup-sheet-card](https://github.com/JUDESTRAHM/lovelace-light-popup-sheet-card): Home Assistant light tile that opens a full-screen sheet with a big brightness slider and action buttons. Replaces the unmaintained light-popup-card (HACS custom repository; default listing pending)
- [Card Gate](https://github.com/JUDESTRAHM/lovelace-card-gate): put any card behind a password or confirm tap.
- [Radio Picker Card](https://github.com/JUDESTRAHM/lovelace-radio-picker-card): radio station picker.

## Development

```
npm install
npm test        # jsdom tests against a mocked hass
npm run screenshot
```

MIT licensed.
