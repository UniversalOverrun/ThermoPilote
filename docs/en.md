# Thermopilote

> **On trial.** Thermopilote is recent: let it watch for several days before it controls anything, and report
> problems in the [GitHub issues](https://github.com/UniversalOverrun/ThermoPilote/issues).

Thermopilote shares the power of your home between electric heaters and the water heater, without
going over the limit you choose. It follows presence, off-peak hours and habits, and says why.
**At first it only watches and explains.** It switches devices only when you tick "Control the devices".

- **Power**: the water heater goes first, then each room in turn. Heater power is learned or typed.
- **Heater that trips**: if ticked for that heater, when it is on but draws nothing for 30 min in a cold room, its
  power is cut for 1 min then restored, up to 3 times, then an alert is sent.
- **Rooms**: comfort, night, eco, away and frost protection. Heating starts early to be ready on time.
- **Water heater**: during off-peak hours, for a time learned from your use, or for a daily time you choose. Five modes.
- **Absences**: start and end with date and time. The home is warm when you return. Heating may restart hours
  earlier on purpose, when electricity is cheaper; the card says why.
- **Electricity contract**: off-peak, flat price, cheaper weekends, super off-peak, Tempo or EJP, with optional
  prices. Or follow the contract set up in Gladys (Energy monitoring page), from any integration that provides one:
  prices, hours, special days and market prices. Prices can also come from a device, such as EDF Energy UK (day and
  night rates; type the off-peak hours yourself). Tempo and EJP days come from Gladys, else from selectra.info.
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

Follow the numbers on each picture. The home shown is an example. The interface is in French.

### 1. Open the interface

![Gladys page: Configuration tab, address of the interface](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/ouvrir.png)

1. Open the **Configuration** tab of the integration.
2. The address of the interface is shown at the top of this page, right after the installation. Open it from your home
   network.

If the full address is missing, type the IP address of your Gladys followed by the number shown. It is in Gladys:
**Settings**, **System**.

### 2. Sign in with your Gladys account

![Sign-in page: email, password, button](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/connexion.png)

1. Type the email of your Gladys administrator account.
2. Type its password. It is not kept.
3. Click **Se connecter**. The first time, this also links Gladys.

Each device stays signed in if you come back at least once a month, even after an update. To sign out everywhere:
**Réglages**, **Connexion**, "Déconnecter tous les appareils".

- **Other accounts are refused**, as for the settings of an integration in Gladys. The dashboard cards work for everyone.
- **Forgot the password?** Change it in Gladys. Thermopilote has no other one.
- **Gladys is down?** Nobody can sign in. A device already signed in can still open the interface.
- **Two-factor authentication** protects Gladys Plus, not the local account. Use the email and password of the local account.

The interface uses `http`, like Gladys opened through its local address: on your home network, the password is not encrypted
while you sign in. Only sign in from a network you trust, and never open this port to the internet.

### 3. Draw your home

![Plan tab: room, sensor and heater tools, settings panel](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. Pick **Pièce** (room), then draw a rectangle. For an L-shaped room, draw it full size, then put the small room
   over its corner.
2. Pick **Capteur** (sensor), then touch the place where it is.
3. Do the same with **Chauffage** (heater), doors, windows and stairs.
4. Touch anything on the plan to see its settings here.

### 4. Pick the devices

![Devices tab: sensor and switch of each room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

1. Open the **Appareils** tab.
2. Pick the temperature sensor of each room. Type a few letters to search.
3. Pick the switch of each heater. Its power measurement is found automatically.

### 5. Add the cards to your dashboard

![Three cards with their buttons](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/cartes.png)

1. **Open the interface**, even through Gladys Plus, if you can reach your home network.
2. **+ 0.5 °C** and **− 0.5 °C** change the room temperature.
3. **Change mode** picks a mode and how long it lasts, or a forced stop.
4. **Something unusual**, on the water heater: no hot water left, a lot of water used, or guests tonight. It ends by
   itself once the water is hot, and does not change what has been learned.

### 6. Let it control the devices

![Settings tab (1), control checkbox (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/commander.png)

Turn off your older heating scenes first. Then open **Réglages** (1) and tick **Commander les appareils** (2).

Good to know:

- Readings can arrive minutes late. A new heater waits until the room for it is certain.
  An oven switched on between two readings stays invisible until the next one: keep a margin.
- Select a window on the plan to pick its opening sensor. Heating pauses after the delay you choose (5 seconds by default). Without one, a fast temperature
  drop pauses the room.
- A door can have an opening sensor too, optional. Left open for 5 minutes towards a cooler room, the room is not
  heated above its neighbour, and never below its own Eco. You can also choose to be told only.

## See what has been learned

The **Apprentissage** tab shows, room by room, what the sensors have taught. These habits are used to estimate the
temperature when a sensor fails. Learning is complete after 7 days of readings.
It also shows heating speed, power, the quick drop that suggests an open window, water heaters, presence habits and the
meter delay. Each value says whether it is learned, a default or chosen by hand.

## Plan an absence

![Absences tab: checkbox and dates](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/absence.png)

Open **Absences** (1), tick the box (2) and set the departure and return dates (3). Once away, **Change return** on
the card keeps the real departure.

By default the home is heated to Eco for your return, and Comfort starts when someone is back. In **Absences** or
**Settings** you can choose Comfort instead: the home is then already warm.

## Alerts on your phone

![Gladys scene: Thermopilote alert trigger, send a message action](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/alerte.png)

Create a Gladys scene with the **Thermopilote alert** trigger and a **Send a message** action using the
"Alert text" variable. Each problem is sent once, after 5 minutes. Urgent ones come back every 24 hours.
The **Réglages** tab of the interface has a test button, under **Alertes sur ton téléphone**.

## Connection badge

Add the **Thermopilote** device from the **Discovery** tab. It gives the planned
and remaining power, and a badge:

- **Local**: Gladys was read less than 5 minutes ago.
- **Local with an orange dot**: readings work, but something needs a check (silent
  sensor, missing switch, heater at 0 W).
- **Unreachable**: not linked yet, key refused or Gladys not answering.

It never shows "Cloud": everything stays on your network.

## Address and port of the interface

Gladys picks a free port for the interface; an integration cannot choose it. It survives updates and restarts, and only
changes after an uninstall. The "Open the interface" button on the cards and the Configuration page always have the
current address.

## Export, import, get help

In **Réglages**, under « Sauvegarde et aide »:

- **Export**: one file with the plan, devices, schedules, settings and everything learned, the log, the records, consumption, costs and curves. Tick what you want in it.
- **Import**: shows what will change first, and can be undone. Unknown devices have to be selected again. A file from
  another installation turns "Control the devices" off, and its consumption is ignored. A percentage shows the import,
  then how much history has been read back from Gladys; you can leave the page meanwhile.
- **Export for a problem**: also decisions, the log and up to a year of readings. Names are replaced by default.

These files never hold the password, the access key, an address or your location. **Do not post a problem file in
public**, not even on GitHub: presence hours show when the home is empty. Open an issue without it and ask how to send it
privately.

## Good to know

- "≈" means the temperature is estimated from the neighbouring rooms. An open room counts more than stairs, a door
  or a wall. In the **Plan** tab, tick « Bouche de VMC » for rooms with an air extraction vent.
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
  They heat together when the maximum power covers them and all the heaters. Otherwise they take turns, so
  that the heaters keep some power.
- A room can keep the same mode while someone is home. It switches to away when everyone leaves. An
  open window and the power limit still come first.
- The estimated hours of an activity can be replaced by your own, up to 6 time slots.
- Each activity of a room can have its own temperature.
- Energy use comes from the power measured by each switch. The history kept by Gladys is read once,
  up to 30 days.
- To show the water heater, add a "One room or the water heater" card and pick it in the card settings.
  With several bedrooms, the **Réglages** tab tells which one is "Bedroom 1", "Bedroom 2"…
  The chart is chosen in the settings of each card, and the drawing style in **Réglages**.
