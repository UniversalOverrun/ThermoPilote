# Thermopilote

> **On trial.** Thermopilote is recent: let it watch for several days before it controls anything, and report
> problems in the [GitHub issues](https://github.com/UniversalOverrun/ThermoPilote/issues).

This guide describes version 0.1.60. Follow the numbers on each picture. The home shown is an example. The interface is in
French; the configuration form and the dashboard cards are partly translated.

## 1. In short

Thermopilote shares the power of your home between electric heaters and the water heater, without
going over the limit you choose. It follows presence, off-peak hours and habits, and says why.
**At first it only watches and explains.** It switches devices only when you tick "Control the devices".

- **Power**: the water heater goes first, then each room in turn.
- **Rooms**: comfort, night, eco, away and frost protection. Heating starts early to be ready on time.
- **Water heater**: at the end of off-peak hours, for a time learned from your use, or one you choose.
- **Absences**: departure and return, with date and time.
- **Home**: draw it, then see it in 3D with the temperature and the target of each room.
- **Costs**: in euros or cents, if you type your prices.
- **Broken sensor**: reported, then replaced by an estimate ("≈").
- **Alerts**: on your phone, through a Gladys scene.

## 2. Before you start

You need:

- Gladys 5.3 or later, and a Gladys **administrator account**;
- heaters and a water heater that Gladys can already switch on and off;
- if possible, a temperature sensor in each room, and switches that measure power.

**If Thermopilote or Gladys stops, each device keeps its last state.** Keep every heater's own thermostat at a sensible
temperature. Thermopilote does not replace your electrical panel's protection.

## 3. Getting started

### Install

In Gladys, open the **Integrations** page, search for "Thermopilote" and install it. The version offered can be a few hours
late: in the **Supervision** tab, **Force update** installs the latest one.

### Open the interface

![Gladys page: Configuration tab, address of the interface](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/ouvrir.png)

1. Open the **Configuration** tab of the integration.
2. The address of the interface is shown at the top of this page, right after the installation. Open it from your home
   network.

If the full address is missing, type the IP address of your Gladys followed by the number shown. It is in Gladys:
**Settings**, **System**.

### Sign in with your Gladys account

![Sign-in page: email, password, button](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/connexion.png)

1. Type the email of your Gladys administrator account.
2. Type its password. It is not kept.
3. Click **Se connecter**. The first time, this also links Gladys.

Each device stays signed in if you come back at least once a month, even after an update. To sign out everywhere:
**Réglages**, **Connexion**, "Déconnecter tous les appareils".

- **Other accounts are refused**, as for the settings of an integration in Gladys. The dashboard cards work for everyone.
- **Forgot the password?** Change it in Gladys. Thermopilote has no other one.
- **Eight failed tries?** Wait 5 minutes.
- **Gladys is down?** Nobody can sign in. A device already signed in can still open the interface.
- **Two-factor authentication** protects Gladys Plus, not the local account. Use the email and password of the local account.

The interface uses `http`, like Gladys opened through its local address: on your home network, the password is not encrypted
while you sign in. Only sign in from a network you trust, and never open this port to the internet.

### Draw your home

![Plan tab: room, sensor and heater tools, settings panel](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. Pick **Pièce** (room), then draw a rectangle. For any other shape, pick **Tracer** (trace), then touch each corner;
   touch the first point to close the room.
2. Pick **Capteur** (sensor), then touch the place where it is.
3. Do the same with **Chauffage** (heater), doors, windows and stairs.
4. Touch anything on the plan to see its settings here.

To change a room, touch it:

- the orange squares resize it, one at each corner;
- **Changer la forme** (change shape): drag a corner or a wall, add a corner, or turn the room with the blue dot. Walls snap
  to right angles or 45°; « N'importe quel angle » (any angle) frees them;
- **Retracer cette pièce** (redraw) gives it a new outline. It keeps its devices, settings and everything it learned, which
  deleting it would lose;
- **Verrouiller** (lock), next to its name, prevents moving or resizing it by accident.

Tick « Bouche de VMC » for rooms with an air extraction vent: the estimated temperature is then more accurate.

### Pick the devices

![Devices tab: sensor and switch of each room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

1. Open the **Appareils** tab.
2. Pick the temperature sensor of each room. Type a few letters to search.
3. Pick the switch of each heater. Its power measurement is found automatically.

Without a power measurement, type the power of the heater in the **Énergie** tab.

### Say who is home

![People tab: presence, habits and early start](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/personnes.png)

In **Personnes**, add each person and choose how their presence is known: Gladys presence, set hours, or a button. With
nobody listed, the home counts as occupied.

## 4. Let it control the devices

![Settings tab (1), control checkbox (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/commander.png)

Turn off your older heating scenes first. Then open **Réglages** (1) and tick **Commander les appareils** (2).

An order without effect is sent again, then reported. A switch changed several times by something else is reported too.

## 5. The interface, tab by tab

### Maison (home)

![Home tab: the 3D home and the selected room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/maison.png)

The picture is the same as on the **Maison** dashboard card. Touch a room or its name to see its temperature, mode, reason and energy use. « Cible » is the target. A full flame means that the
heater really is heating, a grey one that it is off. Badges: blue, window open; purple, heated by something else; red, heater
to check; grey, forced off; dark orange, silent sensor (?) or weak battery; orange arrow, warming up before someone arrives. You can change the temperature until the next mode change, for a few hours, or for good
(« Définitif »). On dashboard cards a change always ends: « Définitif » is only on this page. An open window or an empty home still comes first.

### Énergie (energy)

![Energy tab: power right now and share of each room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/energie.png)

Planned power against your limit, then a chart of your choice for the whole home and for each room. Costs are shown when your
prices are known. Below: the power, priority and forced stop of each device. Energy use comes from the power measured by each
switch. The history kept by Gladys is read once, up to 30 days.

### Programme (schedule)

![Schedule tab: the day of each room, midnight to midnight](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/programme.png)

The picture shows the day of each room and of the water heater: one colour per mode, with the temperature. The white line is the
time right now. Before it, what happened; after it, what is **planned** from your hours, habits and absences. Stripes mean
heating ahead of time. "Demain" shows tomorrow. An open window or a change by hand alters what follows. A gap in the past
means Thermopilote was stopped.

Below, say what each room is for: sleeping, washing, cooking, working… The hours are estimated, or replaced by your own, up to
6 time slots, each in Comfort, Eco or Night mode. If two slots overlap, Comfort wins, then the warmest. Each activity can have its own temperature. A room can also keep the same mode while someone is home; it
switches to away when everyone leaves.

### Températures

One row per room, one column per mode. Below, the heating speed, measured or chosen by hand.

### Apprentissage (learning)

![Learning tab: what each room has learned](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/apprentissage.png)

The **Apprentissage** tab shows, room by room, what the sensors have taught. These habits are used to estimate the
temperature when a sensor fails. Learning is complete after 7 days of readings.
It also shows heating speed, power, the quick drop that suggests an open window, water heaters, presence habits and the
meter delay. Each value says whether it is learned, a default or chosen by hand.

**Cooling** is measured with the heater off and the window closed: 2 hours in total, over several stops. The first 30 minutes of
each stop are left out.

Every heating of 20 minutes or more is kept for a year, with the weather, the people at home and the nearby rooms. After
20 of them over 10 days, Thermopilote keeps only what really predicts better when the room will be warm.

### Journal (log)

![Log tab: things to check and decisions](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/journal.png)

At the top, what needs your attention. Below, each decision with its reason. One week is kept, one month for faults.

### Réglages (settings)

![Settings tab: sections to open](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/reglages.png)

## 6. Dashboards

The pictures in this part come from a real Gladys dashboard, in French, filled with an example home.

![A Gladys dashboard with the five Thermopilote cards](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-maison.jpg)

Thermopilote adds five cards to Gladys:

- **Home**: the drawing of your home, each room's temperature and target, off-peak or peak hours, and the mode.
  Or “Today's schedule”: the day of each room and the next changes. “Very large text” keeps every line, for a phone.
- **Energy and water heater**: power right now, power still available, and the state of each room
  or a chart.
- **Absence**: departure, return, restart time and frost protection. Or "Who is home", and since when: a
  portrait for each person, or the day of each person, with the expected hours in stripes. An empty part is not known yet.
  Photos come from Gladys accounts.
- **One room or the water heater**: pick which one in the card settings.
- **Settings**: quick settings (automatic or manual, summer, maximum power, faults), or the menus of the Settings page:
  one fixed menu, or "All menus" with a **Change menu** button. Anyone who sees the dashboard can change them.
  “Whole interface” shows the 11 tabs of the web page as pictures, with buttons below to change tab, move on and edit. Give
  this card the full width. On a phone, pick “large text”, or “over several cards”: place cards 1, 2, 3… under each other, six at
  most. The page flows through them, the first one has the buttons and the last one moves on. The plan can be seen there but not drawn. Anyone who sees the dashboard can use these buttons.

"≈" in front of a value means it is estimated, for example in a room without a sensor.

### Add a card

![The "new widget" panel of Gladys, with the Thermopilote cards at the bottom](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-ajouter.jpg)

1. Open the dashboard, press the pencil at the top right, then a **+** where you want the card.
2. In the panel, scroll down to the integration widgets and pick a Thermopilote card.
3. Fill in the card settings if it has some, then save.

To create a new page, use the **+** next to the names of your dashboards. To change a card, press its gear.

![The settings of the room card](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-carte.jpg)

You can add the same card several times with different settings.

### Example: one page per room

![A bedroom page: thermostat, 24 h dial and bars over 14 days](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-piece.jpg)

This page holds the **One room or the water heater** card three times, set to the same bedroom:

1. type **heating state**: a thermostat dial with target, temperature, humidity and mode. The sensor's battery and signal
   are at the top left, in red when weak;
2. type **energy use** with the 24 h dial: when the room was heated. Its buttons go back one day at a time, up to 30
   days, or show the last 7 or 30 days;
3. type **energy use** with bars over 14 days.

To pick the room, open the card settings and use either **Room to show** (add each room once from the Discovery page of Thermopilote in Gladys: it becomes a small device with no measurements) or **Or type its name**, which accepts small typos. Cards placed before version 0.1.61 keep working.

### Example: an energy page

![Three charts of the whole home: total, share over 7 days and temperatures](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-consommation.jpg)

This is the **Energy and water heater** card, added three times with a different chart: total of the home with its cost,
share of each room over 7 days, and temperatures over 24 h. You can also pick the list of rooms, live watts, a 24 h dial,
rings, bars over 14 days, or the report of the last 30 days (buttons go back month by month, to one year, or compare years): kWh and cost per room against the period before, for as many days and the
same cold outside (needs the weather in Gladys). A dash shows when a comparison would mislead.

### How rooms are named on the drawing

![The Home card with numbers, with temperatures only and with bubbles](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-dessin.jpg)

The **Home** card settings offer four choices: names on the sides (first picture of this part), numbers, temperatures
only, or bubbles.

### Control from the cards

![The "change mode" and "plan an absence" forms opened in the cards](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-boutons.jpg)

Drawings do not react to touch: use the buttons.

- **+ 0.5 °C** and **− 0.5 °C** change the room temperature.
- **Temperature or mode**: type a temperature, or pick a mode or a forced stop, and how long it lasts.
- **Plan an absence** asks for departure and return.
- **Something unusual**, on the water heater card: no hot water left, a lot of water used, or guests tonight. It ends by itself once
  the water is hot, and does not change what has been learned.
- **Open the interface** works even through Gladys Plus, if you can reach your home network.

### On a phone

![The same pages on a phone](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-telephone.jpg)

Cards stack on top of each other and pages move to the bottom of the screen. Put the card you check most first.

## 7. The water heater

In automatic mode there is nothing to do.

- **At first**, it starts 3 hours before the end of off-peak hours.
- **After 7 days of full heatings**, the time follows your needs: the longest of 7 days, with a small margin. Days are kept
  for a year, and compared with days with as many people and the same cold.
- The tank's own thermostat stops it when the water is hot. Once a week, it heats until that stop.
- With more off-peak hours during the day, it tops up the water used.

On its card, **Duration and power** offers automatic or manual. Save “Manual”, then open it again to type the value.

Five modes: automatic, off-peak if someone is home, off-peak even when away, always on, off.

**Something unusual**, on the card: no hot water left (heats now), a lot of water used (full recharge at the next off-peak
hours), guests tonight (full before 7 pm, then again at night). It ends by itself.

Up to four water heaters, each with its own settings: **Appareils** tab, "Ajouter un chauffe-eau".
They heat together when the maximum power covers them and all the heaters. Otherwise they take turns, so
that the heaters keep some power.

### Solar panels

Power your home would send to the grid can heat water or a room instead. Choose in **Réglages**, « Panneaux solaires », or in
the Gladys configuration: nothing (default), hot water, hot water then a room in use, or a room in use only.

- It needs a device in Gladys that tells how much power goes to the grid. It is found automatically, and you can pick another.
  Production alone is not enough.
- A device starts once the surplus covers 80 % of its power for 5 minutes, and stops below half. Short clouds change nothing.
- The room gets 1 °C more, one room at a time. Off-peak hours still heat the water if the sun was not enough.
- Displayed costs count this power at your contract price, so they are slightly too high.

Tested in simulation only, not yet with real panels.

## 8. Contract and prices

In **Réglages**, « Contrat d'électricité »: flat price, off-peak, cheaper weekends, super off-peak, Tempo or EJP. Only the
fields of your contract are shown.

- **The one in Gladys** (Energy monitoring page), from any integration that provides one: prices, hours, special days and
  market prices.
- **Prices from a device**, such as EDF Energy UK (day and night rates). Type the off-peak hours yourself.
- **Prices** are optional. They help choose the cheapest time to restart heating before a return. New prices can be typed
  ahead, with their start date.
- **Tempo and EJP** days come from the Gladys calendar, else from selectra.info, or from a device you pick.

## 9. Absences and returns

![Absences tab: checkbox and dates](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/absence.png)

Open **Absences** (1), tick the box (2) and set the departure and return dates (3). Once away, **Change return** on
the card keeps the real departure.

By default the home is heated to Eco for your return, and Comfort starts when someone is back. In **Absences** or
**Settings** you can choose Comfort instead: the home is then already warm.

Heating may restart hours earlier on purpose, when electricity is cheaper; the card says why.

## 10. Faults and surprises

- **Silent sensor**: replaced by an estimate from the neighbouring rooms ("≈"). An open room counts more than stairs, a door
  or a wall. With no reading nearby, the room heats 15 min per hour, with an alert.
- **Window**: pick its sensor by touching the window on the plan. Heating stops after 5 seconds by default. Without a sensor,
  a fast temperature drop, down below the requested temperature and below the room's coolest hours of the last 24 h, pauses
  the room. A window left ajar is rarely noticed: use a sensor to be sure.
- **Inside door**: a sensor is optional. Left open for 5 minutes towards a cooler room, the room is not heated above its
  neighbour, and never below its own Eco. You can also choose to be told only.
- **Something else heats the room** (extra heater, tumble dryer, oven, strong sun): when a room clearly warms up with
  its heater off, nothing is learned meanwhile. A purple badge with three waves shows on that room, and the learning
  tab and the log say so. Its end is not taken for an open window. A shower also pauses learning, if the sensor
  reports humidity. So does a sensor back after a long silence, for 1 to 3 h, while its temperature settles.
- **Heater that trips**: if ticked for that heater, when it is on but draws nothing for 30 min in a cold room, its power is
  cut for 1 min then restored, up to 3 times, then an alert is sent.
- **Summer: all heaters off** comes before everything else, frost protection included. The water heater
  goes on. Without "Control the devices", turn the heaters off in Gladys too.
- **Forced off (maintenance)** blocks one heater or water heater until you turn it back on, even after an
  update. It comes before everything else. It is not an electrical safety device: always switch off the
  circuit breaker before working on an appliance.

### Alerts on your phone

![Gladys scene: Thermopilote alert trigger, send a message action](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/alerte.png)

Create a Gladys scene with the **Thermopilote alert** trigger and a **Send a message** action using the
"Alert text" variable. Each problem is sent once, after 5 minutes. Urgent ones come back every 24 hours.
The **Réglages** tab of the interface has a test button, under **Alertes sur ton téléphone**.

### Connection badge

Add the **Thermopilote** device from the **Discovery** tab. It gives the planned
and remaining power, and a badge:

- **Local**: Gladys was read less than 5 minutes ago.
- **Local with an orange dot**: readings work, but something needs a check (silent
  sensor, missing switch, heater at 0 W).
- **Unreachable**: not linked yet, key refused or Gladys not answering.

It never shows "Cloud": everything stays on your network.

## 11. Back up, import, reinstall

In **Réglages**, under « Sauvegarde et aide ».

### Export

![Export: the export button, then save the file](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/exporter.png)

Keep everything ticked for a full copy. If the histories are still being read, wait for the end. Click the export button (1),
wait for « Fichier prêt », then save the file (2).

### Import

![Import: pick the file, tick control, import button](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/importer.png)

Pick the file (1): what will change is shown first. Tick the box (2) if Thermopilote must control the devices here; only one
installation should. Then click **Importer** (3). A percentage shows how much history has been read back from Gladys; you can
leave the page meanwhile.

What the file does not contain stays as it was. An import can be undone, except for consumption and curves. Unknown devices
have to be selected again. A file from another home turns control off, and its consumption is ignored.

### Reinstall without losing anything

An update keeps everything. **Uninstalling erases the data of Thermopilote**, so:

1. Export with everything ticked, wait for « Fichier prêt », and save the file.
2. Uninstall. Devices keep their last state: check that no heater stays on for nothing.
3. Install again. If the version is older than yours, use **Force update** in the **Supervision** tab.
4. Open the **Configuration** tab: the address of the interface may have changed.
5. Sign in and import your file, with the control box ticked.
6. Wait for the histories to reach 100 %.

Your dashboard cards stay and work again by themselves.

### Get help

**Exporter pour un problème** adds decisions, versions and up to a year of readings. Names are replaced. No file holds the
password, the access key, an address or your location. **Do not post any of these files in public**, not even on GitHub:
presence hours show when the home is empty. Open an issue without it and ask how to send it privately.

A copy of the plan, devices, schedules and learned values is also kept in Gladys, so it is part of its backups. After a
restore on another machine, you only have to sign in again.

## 12. Common problems

- **The interface does not open.** It works on your home network, not through Gladys Plus. Take the address from the
  **Configuration** tab.
- **The address changed.** Gladys picks a free port; an integration cannot choose it. It survives updates and restarts, and
  can change after an uninstall. The button on the Home card always has the current address.
- **My account is refused.** It must be a Gladys administrator.
- **The Configuration page shows old or default values.** Leave it and open it again from the integration list before saving.
  Do not refresh it: Gladys 5.3.8 then shows default values, and saving them replaces your settings. If that happens, the
  interface offers to put them back.
- **Charts are empty.** After an installation or an import, reading the histories takes time.

## 13. Settings

General settings are in two places: the Gladys **Configuration** tab and the **Réglages** tab of the interface. A change on
one side shows on the other. Those of a room or a device are only in the interface.

- **Maximum power**: 6,000 W by default; set it to match your contract. **Safety margin**: 200 W.
- **Meter delay**: automatic: 5 min at least, or 1 to 2 min when the meter sends a real reading every few seconds. If it slows down,
  the delay goes back up by itself. It is read every 5 to 10 seconds: when an oven goes over
  the limit, a heater is cut as soon as the meter says so. Between two readings the oven stays invisible: keep a margin.
- **Heater turns**: 5 min on and 5 min off at least, 30 min before leaving its turn.
- **Hysteresis**: 0.2 °C on each side of the target.
- **Night**: `22:30-06:30`. **Off-peak hours**: for example `22:00-06:00`.
- **1 °C more before the end of off-peak hours**: on by default.
- **Before a return**: Eco or Comfort.
- **Hot water is mostly used** in the morning, in the evening or both: picks the off-peak period that ends just before.
- **A departure** is believed after 10 min. **A sensor** is silent after 12 hours.
- **Style**: four styles for the home and the charts.
- **Sign-in**: sign out every device.

## 14. Good to know

- Habits need a few weeks before they are used.
- Thermopilote switches devices on and off. It does not drive a pilot wire or the temperature of a smart thermostat.
