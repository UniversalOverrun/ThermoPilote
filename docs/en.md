# Thermopilote

> **On trial.** Thermopilote is recent: let it watch for several days before it controls anything, and report
> problems in the [GitHub issues](https://github.com/UniversalOverrun/ThermoPilote/issues).

This guide describes version 0.1.64. Follow the numbers on each picture. The home shown is an example. The interface is in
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

### Your data stays at home

**Everything is computed locally, on your Gladys machine. Thermopilote sends your data to no server**: your plan, devices,
presence, habits, schedules and energy use stay at home. It has no server on the internet, no account to create and no
statistics.

Only one thing may be read from the internet: with a French **Tempo** or **EJP** contract set to automatic colours, when Gladys
has no calendar for it, it reads the colour of the day on selectra.info. It sends nothing about you or your home. As with any
web page, that site sees your internet address.

What depends on Gladys, not on Thermopilote:

- **Gladys Plus**, if you use it: cards go through it when you are away, and its backup holds the copy of your settings.
- **Your devices and other integrations**: some go through the cloud of their brand.
- **Alerts**: they leave through the service picked in your scene, such as Telegram.

The **Open the interface** button of the cards goes through a page on GitHub that sends you back home. The address of your
Gladys is not sent to that site. An exported file leaves only if you send it yourself.

**Without internet**, this button therefore does not open, but the interface still works. Open its local address directly: it is
written in the **Configuration** tab of Thermopilote. Keep it as a bookmark. Signing in works without internet too: your own
Gladys checks your account.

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

![Plan tab: room, trace, sensor and heater tools, settings panel](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plan.png)

1. **Pièce** (room): draw a rectangle.
2. **Tracer** (trace): for any other shape, touch each corner, then touch the first one to close the room.
3. **Capteur** (sensor): touch the place where it is.
4. **Chauffage** (heater): same thing, as for doors, windows and stairs.
5. Touch anything on the plan to see its place here. **Choisir et régler** opens its settings in the **Appareils** tab.

« Annuler » (undo) goes back one step.

#### Change the shape of a room

![A kitchen with a slanted wall: corners, walls and buttons to change its shape](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/forme.png)

Touch the room. If it is a rectangle, the orange squares resize it, and **Changer la forme** (change shape) gives it corners and
walls to move. Then drag:

- an **orange dot** to move a corner;
- a **white bar** to move a whole wall;
- the **blue dot** to turn the room.

The buttons:

1. **Ajouter un coin** (add a corner): touch a wall where the new corner goes, then drag it. To remove one, touch it, then
   **Retirer ce coin**.
2. **N'importe quel angle** (any angle): walls normally snap to right angles or 45°. This button frees them.
3. **Retracer cette pièce** (redraw): draw its whole outline again. It keeps its devices, settings and everything it learned,
   which deleting it would lose.
4. **Verrouiller** (lock): the room can no longer be moved or reshaped by accident. Its settings can still be changed.

**Wall length**: touch the wall. It turns blue and its length shows under the plan. Type a new one, such as 1,80, then
**Valider** (confirm): it is kept to the centimetre. The circled end moves; **Bouger l'autre bout** picks the other end.

**Revenir à un rectangle** goes back to a rectangle. The 3D home follows the same shape, slanted walls included.

#### Air extraction vents

Tick « Bouche de VMC » for rooms with an air extraction vent: the estimated temperature is then more accurate.

### Pick the devices

![Devices tab: open a room (1), its heater (2), its sensor (3)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/appareils.png)

**Everything you set on a device is in the Appareils tab.** The **Énergie** tab is for looking at what it uses.

1. Open the **Appareils** tab, then touch a room.
2. Pick the device that drives the heater: switch, pilot wire, smart thermostat, valve, stove or air conditioner.
3. Pick the temperature sensor. Type a few letters to search.

Each room is set in one place: power, reset, forced stop, temperature, window and door sensors. Windows and doors are first placed on
the plan. Below the rooms: the water heater and its settings, the main meter, devices that are only measured, and the delay before a
silent sensor is reported.

#### Power measurement

![Devices tab: the switch (1), and the clamp that measures (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/mesure-separee.png)

1. First pick the device that **drives** the heater.
2. In **Mesure de puissance**, pick the one that **measures**. Leave it empty for automatic.

Under each heater, **Mesure de puissance** is set to « Automatique »: when the driving device also measures, they are linked.
You can pick **another device** instead (a clamp, a breaker, a separate module), or **Aucune mesure** (none) when the reading
is wrong. One measurement serves one device only.

#### With no power measurement

A plain contactor is enough. Type the power of the heater, written on its label, right below.

- Heating works the same: only the temperature sensor matters. Power is shared with the watts you typed.
- Energy use and cost are estimated, marked « ≈ »: typed watts × time on.
- A fault takes longer to show: you are warned when a room does not warm up after 3 h of heating. A tripped heater cannot be
  reset automatically.
- The water heater runs for its planned time; Thermopilote cannot tell when it is really hot.

**With no main meter either**, the oven stays invisible. Thermopilote keeps room for it: 1,500 W on top of the safety margin, less with a small contract (a quarter of your maximum power at most, and always enough for your largest device to start), or what you set in **Réglages**. The limit is then not guaranteed: your breaker remains the real protection.

#### Measure a device without controlling it

![Measured only devices: name (1), measurement (2), show in the statistics (3), add (4)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/mesure-seulement.png)

1. Name the device.
2. Pick the plug or breaker that measures it.
3. **Afficher dans les statistiques de consommation** (show in the energy statistics): untick it to leave it out of the charts and
   reports.
4. Add another one with **Ajouter un appareil à mesurer**.

**Appareils** tab, section **Appareils à mesurer seulement**: a computer, a fridge, a washing machine on a measuring plug. Its
power and energy use show in the **Énergie** tab. Thermopilote never switches it. Up to 20 devices.

**Unticked**, it is still measured and still counts in the power limit. With a main meter, its energy moves to "Autre
consommation" (other): the total of the home stays the same. With no main meter, it leaves the total. Tick it again and it comes
back with its history.

#### A pilot wire

![Devices tab, pilot wire heater: who sets the temperature (1), when it must not heat (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/fil-pilote.png)

1. Choose who sets the temperature.
2. Choose the order sent when it must not heat.

Pick the pilot wire module instead of a switch, then choose right below who sets the temperature:

- **Thermopilote, with the room sensor** (default): it sends Comfort to heat, and the stop order once the room is warm enough.
  Set the heater's own Comfort 2 °C above the temperature you want, or it stops too early.
- **The heater**: Thermopilote sends Comfort, Eco or Frost protection, and each temperature is set on the heater itself.

**When it must not heat**: off, frost protection or Eco. In Eco it may still heat, so the power limit is less certain.

#### A smart thermostat

![Devices tab, smart thermostat: manual power (1), watts (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/thermostat-connecte.png)

1. With no power measurement, set **Puissance** to Manuelle.
2. Type the watts of the heater, written on its label.

Pick the thermostat instead of a switch. Thermopilote sends it the temperature of the room, to the half degree, and lowers it
to 5 °C when it must not heat.

- **Turn off its own schedule** and anything else in Gladys that drives it.
- A temperature changed on the thermostat is kept until the next mode change, as with − and +.
- An air conditioner that Gladys shows as a plain thermostat is left alone when set to cool.

> Pilot wires and smart thermostats were tested in simulation with the common Gladys format, not yet on real devices. Watch the
> first days, and tell us if something is wrong.

#### The type of heater

![Devices tab: open the room (1), pick the type (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/type-chauffage.png)

1. In the **Appareils** tab, open the room.
2. Under the device, pick **Type de chauffage**.

This is optional: on "Je ne sais pas" (I don't know), everything works as before. The type gives a better starting point, then
Thermopilote learns.

| Type                                                 | What it changes                                                         |
| ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Convecteur, panneau rayonnant (convector, radiant)   | Heats fast, stops at once.                                              |
| Soufflant ou sèche-serviettes (fan, towel rail)      | Heats very fast, short runs.                                            |
| Inertie sèche ou fluide (dry or fluid inertia)       | Stops a little before the target: it keeps heating once off.            |
| Accumulation (storage heater)                        | Charges during off-peak hours, then gives its heat back during the day. |
| Plancher chauffant (floor heating)                   | Very slow: starts earlier, stops earlier, runs longer.                  |
| Radiateur à eau (hot water radiator)                 | A valve: no power limit, no electricity cost.                           |
| Clim ou pompe à chaleur (air conditioner, heat pump) | For one driven by a plain switch. A real one is recognised by itself.   |
| Poêle à granulés (pellet stove)                      | Few ignitions, and its power supply is never cut.                       |

Thermopilote measures how much each room keeps warming **after the stop**, and stops that much earlier. It needs three stops.
See "Coupe avant la cible" in the **Apprentissage** tab.

#### A hot water radiator

![Devices tab: the valve (1), the type Radiateur à eau (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/vanne-eau.png)

1. Pick the valve: an electric valve or a switch (open, closed), or a smart radiator head.
2. Set **Type de chauffage** to "Radiateur à eau".

For a boiler or the shared heating of a building. The valve counts neither in the power limit nor in the costs, and off-peak
hours change nothing. When several rooms do not warm up together, you get a single message: the water is probably cold.

#### A pellet stove

![Stove: type (1), minimum run (2), ignitions per day (3), rooms it also heats (4)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/poele.png)

1. Pick the stove, then the type "Poêle à granulés".
2. Set the shortest run and the shortest stop: 60 min by default.
3. Set the ignitions per day: 3 at most by default.
4. Touch the rooms it also heats. Their heaters wait while it is lit, unless the room is more than 1 °C below its target.

The stove must show in Gladys as a thermostat, with an off and a heat mode. Thermopilote uses that mode, so the stove finishes
its own shutdown. Turn off its own schedule.

![Stove on a switch: type (1), wired to the thermostat input (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/poele-contact.png)

**On a plug or a switch**, Thermopilote leaves it alone: cutting the power of a burning stove can damage it or fill the room with
smoke. If your switch is wired to the **thermostat input** of the stove, a contact made for this by the manufacturer, tick the
box (2). When in doubt, ask your installer.

#### A reversible air conditioner

![Air conditioner: the device (1), its power (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/clim.png)

1. Pick the air conditioner instead of a switch. It is recognised when Gladys shows its power, mode and temperature.
2. With no power measurement, set **Puissance** to Manuelle and type its watts.

Its own Gladys integration must already work. Thermopilote turns it on and off, chooses heat or cool, and sends the temperature.
Turn off its own schedule.

![Settings tab: Allumage des chauffages (1), Saison (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/saison.png)

1. In **Réglages**, open **Allumage des chauffages**.
2. **Saison** (season): leave it on automatic, or pick winter or summer.

The season applies to the whole home: never heat in one room and cold in another. On automatic it follows the outdoor average
over 3 days: summer from 20 °C up, winter from 16 °C down. In between, nothing changes. This setting and the summer temperatures
show only with an air conditioner.

![Temperatures tab: the summer temperatures (1)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/temperatures-ete.png)

In **Températures**, set those of the summer (1): 26 °C for comfort and night, 28 °C for Eco by default. When you are away, the
air conditioner is off. While it cools, the dial of the room is blue.

**A portable unit, or one with a remote only**, must first be linked to Gladys, for instance with an infrared box that Gladys
shows as an air conditioner.

> Heater types, stoves, valves and air conditioners were tested in simulation with the common Gladys format, not yet on real
> devices. Watch the first days, and tell us if something is wrong.

### Say who is home

In **Personnes**, add each person and choose how their presence is known: Gladys presence, set hours, or a button. With
nobody listed, the home counts as occupied.

## 4. Let it control the devices

![Settings tab (1), control checkbox (2)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/commander.png)

Turn off your older heating scenes first. Then open **Réglages** (1) and tick **Commander les appareils** (2).

An order without effect is sent again, then reported. A switch changed several times by something else is reported too.

## 5. The interface, tab by tab

### Maison (home)

![Home tab: the 3D home and the selected room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/maison.png)

The picture is the same as on the **Maison** dashboard card. Touch a room or its name to see its temperature, mode, reason and
energy use. « Cible » is the target.

Symbols are the same here, on the Home card and on the room card:

| Symbol                  | Meaning                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------- |
| Orange flame            | The heater really is heating.                                                       |
| Orange outline, empty   | On, but no power measured: the reading is not in yet, or the heater cut itself off. |
| Grey, empty flame       | The heater is off, or its thermostat is paused: warm enough.                        |
| Red dot, "!"            | Heater to check: see the **Journal** tab.                                           |
| Blue dot, window        | Window open: the room is not heated.                                                |
| Grey dot, power sign    | Forced off, until you turn it back on.                                              |
| Dark orange dot, "?"    | Silent or broken sensor. The temperature is then estimated.                         |
| Dark orange, battery    | Weak sensor battery.                                                                |
| Purple dot, three waves | Something else heats the room: extra heater, tumble dryer, sun. Learning is paused. |
| Orange dot, arrow       | Warming up before someone arrives.                                                  |

A heater with no power reading at all keeps the full flame while its contactor is on: that is all Thermopilote can know.

You can change the temperature in three ways: until the next mode change, for the number of hours you type, or for good
(« Définitif »). « Définitif » is only on this page: on dashboard cards, a change always ends. An open window or an empty home
still comes first.

### Températures (temperatures and hours)

![Temperatures tab: the day (1), the temperatures (2), the hours (3)](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/temperatures.png)

The temperatures and the hours of each room, on one page.

**The day (1).** The picture shows the day of each room and of the water heater: one colour per mode, with the temperature. The white line is the
time right now. Before it, what happened; after it, what is **planned** from your hours, habits and absences. Stripes mean
heating ahead of time. "Demain" shows tomorrow. An open window or a change by hand alters what follows. A gap in the past
means Thermopilote was stopped.

**The temperatures (2).** One row per room, one column per mode. On a phone, slide the table sideways to see the last ones.

**The hours (3).** Open **Nuit** for the night hours of the whole home, or a room to say what it is for: sleeping, washing, cooking, working… Each activity can have its own temperature. A room can
also keep the same mode while someone is home; it switches to away when everyone leaves.

#### Pick the hours and the mode of each slot

![An activity: chosen hours, mode of the slot, add a slot](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/plages.png)

1. Press **Horaires choisis** (chosen hours): you start from the estimated hours.
2. Change the hours, then pick the mode of that slot: **Confort**, **Éco** or **Nuit** (night).
3. **Ajouter une plage** adds a slot, up to 6. Also pick the days: every day, weekdays or the weekend.

For example, an office in Comfort from 8:30 to 18:00, then in Eco until 22:00. If two slots overlap, Comfort wins, then the
warmest. If you type a temperature for the activity, it comes before the one of the mode. **Reprendre les heures estimées**
clears your choices.

### Énergie (energy)

![Energy tab: power right now and share of each room](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/energie.png)

Planned power against your limit, then a chart of your choice for the whole home and for each room. Costs are shown when your
prices are known. Below: what Thermopilote decides, what each device really does, and its
**Arrêter** button (forced stop). To set a device, open **Appareils**. Energy use comes from the power measured by each
switch. The history kept by Gladys is read once, up to 30 days.

On the **Cadran 24 h** (24 h dial), each room has its ring. The last one, in grey, is **Autre consommation** (other use):
everything Thermopilote does not control, such as the oven or the TV. The darker it is, the higher the use, and the time of the
highest use is written below. It needs a main meter in Gladys, and 24 hours to fill up.

**Report** (30 days, this month, last month): kWh and cost of each room, the water heater and the rest of the home, against the
period before, for as many days and the same cold outside (needs the weather in Gladys). A dash shows when a comparison would
mislead. Monthly totals are kept for ten years.

### Personnes (people)

![People tab: pick a person, touch a cell, read the detail](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/personnes.png)

Presence habits are learned over four weeks, or replaced by set hours (**Horaires fixes**). The delay before a
departure is believed is just below the list.

1. Pick **Tout le monde** (everyone) or one person. Each has a colour.
2. Touch a cell: one day and one hour.
3. Read the detail: how often that person was home, and over how many weeks.

A bright colour means "always home", a dark one "never home", and a grey cell "not measured yet". The grid shows **a typical
week**, not the last one: each cell is the average of all weeks for that day and hour, and recent weeks count more.

### Journal (log)

![Log tab: things to check and decisions](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/journal.png)

At the top, what needs your attention. Below, each decision with its reason. One week is kept, one month for faults.

### Apprentissage (learning)

![Learning tab: what each room has learned](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/apprentissage.png)

The **Apprentissage** tab shows, room by room, what the sensors have taught. These habits are used to estimate the
temperature when a sensor fails. Learning is complete after 7 days of readings.
It also shows heating speed, power, the quick drop that suggests an open window, water heaters, presence habits and the
meter delay. Each value says whether it is learned, a default or chosen by hand. The heating speed of a room can be
set by hand on its card.

**Cooling** is measured with the heater off and the window closed: 2 hours in total, over several stops. The first 30 minutes of
each stop are left out.

Every heating of 20 minutes or more is kept for a year, with the weather, the people at home and the nearby rooms. After
20 of them over 10 days, Thermopilote keeps only what really predicts better when the room will be warm.

#### Starting a learning over

What has been learned corrects itself within a few days. When something changes all at once, you can start over instead of
waiting. The buttons are in the **Apprentissage** tab.

![Starting a room over: what is forgotten, what is kept](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/recommencer.png)

| What changed                          | Where to press                                                                       | What is forgotten                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Temperature sensor moved              | Room card, **Capteur déplacé, chauffage changé ?**, then **J'ai déplacé le capteur** | Gaps with other rooms, cooling, heating speed, stored heating runs |
| Heater replaced                       | Same button, then **J'ai changé le chauffage**                                       | Heater power, heating speed, stored heating runs                   |
| Building work, insulation, new window | Same button, then **Tout recommencer**                                               | Everything the room has learned                                    |
| One person's schedule changed         | **Habitudes de présence** card, that person's name                                   | Their days and hours at home                                       |
| Everybody's schedule changed          | **Habitudes de présence** card, **Toute la maison**                                  | Everybody's habits                                                 |
| New water heater                      | Water heater card, **Recommencer**                                                   | Daily heating time and power                                       |
| Moved house                           | **Tout recommencer**, at the bottom of the tab                                       | Rooms, people, water heater and meter                              |

- Nothing is forgotten on the first press. Thermopilote writes what it will forget and what it keeps, then waits for
  **Oui, recommencer**.
- Your settings, the plan, consumption, curves and the log always stay.
- Heating keeps working with the starting values, and gets more precise day after day.
- After a moved sensor, the room learns nothing while its temperature is still settling: 1 to 3 h.
- With several people, the habits of the whole home follow gradually when only one starts over. To go faster, choose
  **Toute la maison**. Habits are used again after four weeks.
- A mistake? **Remettre l'apprentissage d'avant** shows in the same place for 7 days. Only the last choice can be undone,
  and an import clears it.

### Réglages (settings)

![Settings tab: sections to open](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/reglages.png)

## 6. Dashboards

The pictures in this part show the cards in Gladys, in French, with an example home.

![A Gladys dashboard with the five Thermopilote cards](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-maison.jpg)

Thermopilote adds five cards to Gladys:

- **Home**: the drawing of your home, each room's temperature and target, off-peak or peak hours, and the mode. Or **today's
  schedule**.
- **Energy and water heater**: power right now, power still available, and the state of each room, a chart or the **report**.
- **Absence**: departure, return, restart time and frost protection. Or **who is home**.
- **One room or the water heater**: its state, or its energy use.
- **Settings**: quick settings, menus of the Settings page, or the **whole interface**.

Each card has its settings behind its gear. "≈" in front of a value means it is estimated, for example in a room without a
sensor.

### Add a card

![The "new widget" panel of Gladys, with the Thermopilote cards at the bottom](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-ajouter.jpg)

1. Open the dashboard, press the pencil at the top right, then a **+** where you want the card.
2. In the panel, scroll down to the integration widgets and pick a Thermopilote card.
3. Fill in the card settings if it has some, then save.

To create a new page, use the **+** next to the names of your dashboards. To change a card, press its gear.

You can add the same card several times with different settings. The title at the top of a card is its widget name.

### Pick the room of a card

There are two ways. The first one needs a short preparation, once.

#### 1. From the list: add your rooms on the Discovery page

![Gladys, page of Thermopilote: Discovery tab, Add to Gladys button](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/decouverte.jpg)

First draw your rooms in the **Plan** tab of the interface. Then, in Gladys:

1. **Integrations** page, open **Thermopilote Thermostat**, then the **Discovery** tab (1), between "Devices" and
   "Configuration". Your rooms and water heater are already in the list: no need to scan.
2. Press **Add to Gladys** (2) under a room, and **wait for the green "Already added" badge** before the next one. Too fast,
   Gladys may miss one without telling you: press its button again.

Gladys creates a small device named after the room. "No feature" is normal: it measures nothing and controls nothing, it only
fills the list of the cards.

Then, on your dashboard:

![The card settings: Room to show, Or type its name](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-carte.jpg)

1. Press the pencil, then the gear of the card. In **Room to show** (1), pick the room.
2. Pick the **card type**: heating state, or energy use. Then save.

- **Do not delete these devices in Gladys**: the cards use them to know their room.
- A room drawn later shows up on the Discovery page by itself: you only have to add it to Gladys the same way.

#### 2. By typing its name

In **Or type its name** (2), type the name of the room. Nothing to prepare, and small typos are accepted. If a room is also
picked in the list, the list wins.

**Former choice (leave empty)** is only for cards placed before version 0.1.61. They keep working without any change.

### Example: one page per room

![A bedroom page: thermostat, 24 h dial and bars over 14 days](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-piece.jpg)

This page holds the **One room or the water heater** card three times, set to the same bedroom:

1. type **heating state**: a thermostat dial with target, temperature, humidity and mode. The sensor's battery and signal
   are at the top left, in red when weak;
2. type **energy use** with the 24 h dial: when the room was heated;
3. type **energy use** with bars over 14 days.

### The symbols of a room

![Six cards of a bedroom, with different symbols](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-symboles.jpg)

They are on the right of the dial, the same as on the home: see the table in part 5, **Maison** tab.

### Look back at earlier days

![The energy use of a bedroom: an earlier day, 7 days and 30 days](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-jours.jpg)

Under the **energy use** card of a room:

- **‹ Previous day** and **Next day ›**: one day at a time, up to 30 days back;
- **7 days** and **30 days**: one bar per day, with the total and the cost;
- **Today**: back to today. The card also goes back by itself after an hour.

This only applies to the card you press: the others keep their day and their picture. The period of a report works the same
way.

Days before the 0.1.61 update have their energy use, but not always their heating hours.

### Example: an energy page

![Three charts of the whole home: total, share over 7 days and temperatures](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-consommation.jpg)

This is the **Energy and water heater** card, added three times with a different chart: total of the home with its cost,
share of each room over 7 days, and temperatures over 24 h. You can also pick the list of rooms, live watts, a 24 h dial,
rings, bars over 14 days, or the report.

### The report: 30 days, months and years

![The report of the last 30 days, of a year, and two years compared](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-bilan.jpg)

**Energy and water heater** card, chart **Last 30 days**: kWh and cost of each room, the water heater and the rest of the home,
with the difference. The buttons:

- **‹ December**, for example: goes back month by month;
- **Choose period**: a month, a year, or the years side by side;
- **Last 30 days**: back to the start.

### How rooms are named on the drawing

![The Home card with numbers, with temperatures only and with bubbles](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-dessin.jpg)

The **Home** card settings offer four choices: names on the sides (first picture of this part), numbers, temperatures
only, or bubbles.

### Today's schedule

**Home** card, setting "Card": the day of each room and of the water heater, with the next changes below. A button shows
tomorrow. **Very large text** shows the same lines, almost twice as big. No room is left out.

### Who is home

![Portraits, and the day of each person](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-personnes.jpg)

**Absence** card, setting "Card": **portraits** (who is home, and since when) or the **day of each person**, from midnight to
midnight, with the expected hours in stripes. An empty part is not known yet.

The photo is the one of the person's **Gladys account**, found by the account or the same first name. A new photo shows up within
the hour. Without a photo, the card shows the first letter.

### The whole interface in a card

![Schedule in very large text, interface in large text, and over several cards](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-gros-texte.jpg)

**Settings** card, setting "Menu to show":

- **quick settings**: automatic or manual, summer, maximum power, early start, faults;
- **one fixed menu**, or **all menus** with a **Change menu** button;
- **whole interface, very large card**: the 10 tabs of the web page as pictures, with buttons below to change tab, move on and
  edit. Give this card the full width;
- **whole interface, large text**: the same, almost twice as big, with nothing left out. The page is longer and moves on with the
  buttons;
- **whole interface over several cards**: place cards 1, 2, 3… under each other, six at most. The page flows through them. The
  first one has the buttons, the last one moves on.

Colours can be dark or light. The plan can be seen there but not drawn; picking devices, exporting and signing in stay in the
interface. **Anyone who sees the dashboard can use these buttons**, and a menu or tab changed is changed for everyone.

### Control from the cards

![The "change mode" and "plan an absence" forms opened in the cards](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-boutons.jpg)

Drawings do not react to touch: use the buttons.

- **+ 0.5 °C** and **− 0.5 °C** change the room temperature.
- **Temperature or mode**: type a temperature, for example 20.5, and leave "Keep the mode, change temperature". Or pick another
  mode, or the forced stop. Then pick how long it lasts and send. A change always ends at the next mode change or after the time
  you chose; a forced stop lasts until you turn the device back on.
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

### Its settings on its card

![The water heater card, with the duration and power form](https://raw.githubusercontent.com/UniversalOverrun/ThermoPilote/main/docs/images/guide/tableau-eau.jpg)

The water heater buttons are only on **its** card: **One room or the water heater**, with the water heater as the room.

- **Something unusual**: see below.
- **Duration and power**, on the **energy use** type: automatic or manual, for the heating time per day and for the power. The time
  can also be unlimited. Send "Manual", then open it again to type the value.
- **Settings**: the mode, the off-peak hours and when hot water is used.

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

By default the home is heated to Eco for your return, and Comfort starts when someone is back. In the **Absences**
tab you can choose Comfort instead: the home is then already warm.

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
- **Summer: all heaters off** comes before everything else, frost protection included. An air conditioner may still cool, never heat. The water heater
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

- **The “Open the interface” button does not work without internet.** It goes through a page on GitHub, because Gladys cards
  only accept `https` links. Open the local address written in the **Configuration** tab, and keep it as a bookmark.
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
one side shows on the other. Those of a room or a device are only in the interface. Night hours are in the **Températures** tab, the
water heater and silent sensors in **Appareils**, departures in **Personnes**, returns in **Absences**.

- **Maximum power**: 6,000 W by default; set it to match your contract. **Safety margin**: 200 W.
- **Power kept for the rest of the home**: used only without a main meter. Automatic: 1,500 W, less with a small contract.
- **Meter delay**: automatic: 5 min at least, or 1 to 2 min when the meter sends a real reading every few seconds. If it slows down,
  the delay goes back up by itself. It is read every 5 to 10 seconds: when an oven goes over
  the limit, a heater is cut as soon as the meter says so. Between two readings the oven stays invisible: keep a margin.
- **Season**: automatic, winter or summer. Used only with a reversible air conditioner.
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
