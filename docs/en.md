# Thermopilote

Thermopilote shares the power of your home between electric heaters and the water heater, without
going over the limit you choose. It follows presence, off-peak hours and habits, and says why.
**At first it only watches and explains.** It switches devices only when you tick "Control the devices".

- **Power**: the water heater goes first, then each room in turn. Heater power is learned or typed.
- **Rooms**: comfort, night, eco, away and frost protection. Heating starts early to be ready on time.
- **Water heater**: at the end of off-peak hours, for a daily time that is automatic or chosen. Five modes.
- **Absences**: start and end with date and time. The home is warm when you return.
- **Home**: draw floors, rooms and heaters, then see it in 3D with every temperature.
- **Broken sensor**: reported, then replaced by an estimate ("≈") from a neighbouring room, so the room
  stays heated. With no neighbouring reading, it heats 15 min per hour, with an alert.
- **Alerts**: heater at 0 W, stuck switch, open window.

Before controlling devices, turn off your older heating scenes. **If Thermopilote or Gladys stops, each
device keeps its last state**, so keep every heater's own thermostat at a sensible temperature. It does
not replace your electrical panel's protection.

The interface is in French for now. The configuration form and the dashboard
cards are partly translated.

## Getting started

1. Install the integration and open its **Configuration**. An interface password
   has been created: write it down or change it.
2. In the **Supervision** tab, click **Open** next to the Thermopilote interface.
   You must be on your home network and have opened Gladys through its local address. Once Gladys is
   linked, the right address is shown at the top of the **Configuration** tab.
3. Enter the password, then link Gladys with the email and password of an account.
   They are used once to create an access key and are not kept.
4. In **Plan**, draw the rooms, doors, sensors and heaters.
   For an L-shaped room, draw it full size, then put the small room over its corner.
5. In **Appareils**, pick the Gladys device of each sensor and heater. The power
   measurement of a switch is found automatically.
6. Add the Thermopilote cards to your dashboard.

Good to know:

- Readings can arrive minutes late. A new heater waits until the room for it is certain.
  An oven switched on between two readings stays invisible until the next one: keep a margin.
- Select a window on the plan to pick its opening sensor. Without one, a fast temperature
  drop pauses the room.

## Alerts on your phone

Create a Gladys scene with the **Thermopilote alert** trigger and a **Send a message** action using the
"Alert text" variable. Each problem is sent once, after 5 minutes. Urgent ones come back every 24 hours.
The **Réglages** tab of the interface has a test button.

## Connection badge

Add the **Thermopilote** device from the **Discovery** tab. It gives the planned
and remaining power, and a badge:

- **Local**: Gladys was read less than 5 minutes ago.
- **Local with an orange dot**: readings work, but something needs a check (silent
  sensor, missing switch, heater at 0 W).
- **Unreachable**: not linked yet, key refused or Gladys not answering.

It never shows "Cloud": everything stays on your network.

## Good to know

- "≈" means the temperature is estimated from a neighbouring room.
- Habits need a few weeks before they are used.
- The interface does not open through Gladys Plus. The cards do.
- A copy of the plan, devices, schedules and learned values is kept in Gladys, so it is part of its backups.
  After a restore on another machine, only the link to Gladys has to be made again.

## Settings

Every setting of the Gladys **Configuration** is also in the **Réglages** tab of the interface. A change on
one side shows on the other. Before
saving in Gladys, leave its Configuration page and open it again from the integration list. Do not
refresh it: Gladys 5.3.8 then shows default values, and saving them replaces your settings. If that
happens, the interface offers to put them back.

## Temperatures, energy use and charts

- Change a room temperature from its card or the **Maison** tab: for good, for a few hours, or until
  the next mode change. An open window or an empty home still comes first.
- **Summer: all heaters off** comes before everything else, frost protection included. The water heater
  goes on. Without "Control the devices", turn the heaters off in Gladys too.
- **Forced off (maintenance)** blocks one heater or water heater until you turn it back on, even after an
  update. It comes before everything else. It is not an electrical safety device: always switch off the
  circuit breaker before working on an appliance.
- Up to four water heaters, each with its own settings: **Appareils** tab, "Ajouter un chauffe-eau".
- A room can keep the same mode while someone is home. It switches to away when everyone leaves. An
  open window and the power limit still come first.
- The estimated hours of an activity can be replaced by your own, up to 6 time slots.
- Each activity of a room can have its own temperature.
- Energy use comes from the power measured by each switch. The history kept by Gladys is read once,
  up to 30 days.
- To show the water heater, add a "One room or the water heater" card and pick it in the card settings.
  With several bedrooms, the **Réglages** tab tells which one is "Bedroom 1", "Bedroom 2"…
  The chart is chosen in the settings of each card, and the drawing style in **Réglages**.
