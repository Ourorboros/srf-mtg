# Turn Puck

A one-button Wi-Fi puck for ASD-MTG. The active player slaps it to pass the turn, then hands it on. The ring lights up in the next player's colour, and pulses when a turn runs past the limit. The app does all the timing and plays the sounds, so the puck is just a button and lights.

The puck and the app don't connect to each other directly. Both connect over the internet to a free **relay** (an MQTT broker; EMQX Serverless is free) and pass messages through it. So the puck works with the app in any browser, including Safari and the Home Screen version. The puck and the iPad both need Wi-Fi with internet.

What's in this folder:
- `firmware/TurnPuck/`: the firmware (`TurnPuck.ino`) and the relay certificates (`certs.h`)
- `case/`: the 3D-printable case (STL files to print, and the editable OpenSCAD model)
- `parts-digikey.csv`: the parts list with DigiKey part numbers

## Parts

| Part | Notes |
|---|---|
| Seeed Studio XIAO ESP32-C3 | Wi-Fi, USB-C, and a built-in battery charger. **Fit the antenna it comes with**, because Wi-Fi range is poor without it. |
| Adafruit NeoPixel Ring, 24 RGB LEDs (#1586) | Plain RGB, not RGBW. |
| Adafruit Massive Arcade Button, 100 mm, **white** (#1187) | The white dome lets the ring tint the whole button. |
| 3.7 V 1200 mAh LiPo with JST-PH plug (Adafruit #258) | About 62 × 34 × 5 mm. Check the polarity against the XIAO's pads. |
| Mini round rocker switch, Adam Tech SW-R3-1A-A-1-2 | Snaps into a 14.4 mm hole in the case wall. |
| 330 Ω resistor | Between the XIAO and the ring's data input. |
| 470–1000 µF capacitor, 6.3 V or higher | Across the ring's power, to protect the LEDs. |
| 4 × M3 × 8 mm screws, 4 × stick-on rubber feet | The feet stop the puck sliding when it's slapped. |

Optional but handy: a **JST-PH 2-pin socket with leads**, so the battery can be unplugged without cutting its plug off.

**Tools:** a soldering iron with a fine tip (around 330 °C), solder, wire strippers, flush cutters, a multimeter, heat shrink tubing, hot glue or foam tape, and a small screwdriver. For wire, thin stranded 24–26 AWG, ideally silicone-covered, in red, black and one other colour.

**Battery safety:** never let the two battery leads touch, keep the iron away from the battery, and check polarity with the multimeter before connecting it. Reversed polarity will kill the XIAO.

## Wiring

There are only three connections to the XIAO, plus power:

```
XIAO ESP32-C3     Goes to
-------------     -------
D1  ───────────── Button microswitch NO tab      COM tab → GND
D2  ──[330 Ω]──── LED ring DIN
GND ───────────── button COM tab

Battery + ──[switch]──┬── XIAO BAT+ pad (underside)
                      └── LED ring 5V/PWR    (capacitor across ring 5V/GND, striped leg to GND)
Battery – ────────────┬── XIAO BAT– pad (underside)
                      └── LED ring GND
```

- The button uses the board's internal pull-up, so it needs no resistor.
- The XIAO only charges the battery while the switch is **on** and USB-C is plugged in.

## Assembly

### 1. Print and test-fit the case

1. **Measure your button first.** Three values in `case/turn_puck_case.scad` are estimates:
   - `button_hole_d` (default 30)
   - `switch_depth` (default 38)
   - `switch_column_d` (default 34)

   Change them in OpenSCAD's Customizer, press F6, and use File → Export → Export as STL.
2. **Print both parts.** Print `turn_puck_body.stl` open side up, and `turn_puck_lid.stl` as it's oriented in the file. Use PLA or PETG, 0.2 mm layers, 3 walls, 15–20 % infill, no supports.
3. **Dry-fit everything:** the button in the lid hole, and the XIAO, switch and battery in the body. Sanding or reprinting is easier now than after soldering.

### 2. Flash the XIAO

1. Press the antenna's tiny connector onto the XIAO's antenna socket until it clicks.
2. Plug the XIAO into your computer with USB-C and upload the firmware (see **Flashing** below).

### 3. Ring and button (these live in the lid)

1. **Ring wires.** Solder three wires to the ring's **input** side, the pad marked DIN or IN, not DOUT. Leave about 12 cm of slack, so the lid can sit open beside the body while you work.
   - **DIN:** through the **330 Ω resistor**. Put the resistor at the ring end and heat-shrink it.
   - **5V/PWR** and **GND:** to the ring's power pads.
2. **Capacitor.** Solder it across the ring's 5V and GND pads, with the **striped (−) leg on GND**.
3. **Ring into the lid.** Lay the ring face up in the lid's round recess and feed the wires down through the slot.
4. **Button.** Push it through the lid hole, through the middle of the ring, and tighten its nut from underneath. Clip the microswitch onto the bottom.
5. **Microswitch wires.** The microswitch has three tabs: solder one wire to **COM** and one to **NO** ("normally open"). Leave the third tab unused. The button's built-in LED needs 12 V, so leave it unconnected; the ring does the lighting.

### 4. Power

1. **Switch.** Thread two wires through the wall hole, solder them to the rocker switch, then snap the switch into the hole from outside.
2. **Battery lead.** Use the JST-PH socket, or cut the battery's plug off **one wire at a time**.
3. **Battery + and the switch.** Battery + goes to one switch terminal. Join the other switch terminal to the XIAO's **BAT+** pad and the ring's **5V** wire with a small solder splice, and cover it with heat shrink.
4. **Battery −.** Join it to the XIAO's **BAT−** pad and the ring's **GND** wire.
5. **Signal wires.** Ring DIN (through its resistor) goes to **D2**. Button NO goes to **D1**, and button COM goes to **GND**.
6. **Check for shorts.** With the switch **off**, use the multimeter to check that power and ground aren't connected to each other. Then plug the battery in.

### 5. Bench test, before closing the case

1. **Switch on.** The ring circles **purple**, which means setup mode. That shows the power, the XIAO and the ring all work.
2. **Press the button.** The ring flashes white.
3. **Set it up.** Do the Wi-Fi and relay setup (step 3 of **Setting up**, below). The ring goes blue, then amber, then shows one dim light.
4. **Connect the app** and start a game. The ring shows the active player's colour, and pressing the button passes the turn.

### 6. Fit and close

1. **XIAO:** in the front cradle, with USB-C through the hole. The small hole beside it shows the charge light. Hold it with a dab of hot glue on the board's edges, not on the port.
2. **Antenna:** stick it high on the inside wall.
3. **Battery:** at the back, standing on its long edge between the two rails. Hold it with foam tape.
4. **Wires:** tuck them so none sit under the microswitch or get pinched by the lid.
5. **Close:** drop the lid in and fit the four **M3 × 8 mm** screws.
6. **Feet:** stick the rubber feet in the four recesses underneath.

To charge, plug in USB-C with the switch **on**.

## Flashing

1. Install the [Arduino IDE](https://www.arduino.cc/en/software).
2. In **Boards Manager**, install **esp32 by Espressif Systems** (version 3.x). If it isn't listed, add `https://espressif.github.io/arduino-esp32/package_esp32_index.json` under Preferences → Additional boards manager URLs.
3. In **Library Manager**, install these three:
   - **Adafruit NeoPixel** (by Adafruit)
   - **WiFiManager** (by tzapu)
   - **PubSubClient** (by Nick O'Leary)
4. Open `firmware/TurnPuck/TurnPuck.ino`, keeping `certs.h` in the same folder. Choose **Tools → Board → esp32 → XIAO_ESP32C3** and the USB port.
5. Check `NUM_LEDS` and `BRIGHTNESS` at the top, then click **Upload**.

## Setting up

### 1. The relay (once, about 10 minutes)

The free **EMQX Serverless** plan needs no credit card, and its free monthly allowance is far more than a puck and a few iPads use.

1. Go to **emqx.com/en/cloud** and sign up for a free account.
2. Create a new deployment and choose **Serverless**. Pick the region nearest you.
3. **Check the spend limit.** Leave it at **$0**, so it can never charge you.
4. On the deployment's **Overview** page, note the **Address**. It looks like `a1b2c3d4.ala.us-east-1.emqxsl.com`.
5. Go to **Access Control → Authentication** and add a username and password. Use a long random password: anyone who has it could press your puck.

**Using HiveMQ Cloud instead?** It works too, but choose its free **Serverless** plan when you sign up, not the Starter trial, which asks for payment details. Use the **Cluster URL** as the relay address.

### 2. The puck's Wi-Fi and relay

1. **Switch the puck on.** With nothing saved, the ring circles **purple**, and the puck makes its own Wi-Fi network called **TurnPuck-** plus its code, for example `TurnPuck-K7Q2MD`.
2. **Join that network** on a phone. The password is `turnpuck`. A setup page opens; if it doesn't, browse to `192.168.4.1`.
3. **Pick your Wi-Fi.** Tap **Configure WiFi**, choose your network and type its password.
4. **Fill in the relay details:**
   - **Relay address:** the EMQX **Address** (or HiveMQ Cluster URL)
   - **Relay port:** leave it at `8883`
   - **Relay username** and **password:** the ones you created
5. **Note the puck code.** Write down **your puck code**, shown in bold at the top of the page, then tap **Save**.

The ring circles **blue** while joining Wi-Fi, then **amber** while connecting to the relay. It's ready when it shows **one dim light**.

To change the Wi-Fi or relay details later, **hold the button for 5 seconds**. The ring fills up purple and the setup network appears again. If you leave the relay password blank, it keeps the saved one.

### 3. The app

1. In ASD-MTG, tap the **gear** to open Settings, then find **Turn Puck**.
2. Enter the same relay address, username and password, plus the **puck code**.
3. Tap **Connect puck**. The status changes to **Connected** once the puck is on.

These details are saved on that device only, never in backups, and each iPad or phone needs them entered once. The app reconnects to the puck by itself. While the puck is connected, the big Pass turn buttons at the sides of the table hide.

## What the lights mean

| Ring | Meaning |
|---|---|
| Purple, circling | Setup mode: join the TurnPuck-… network from a phone |
| Purple, filling up | You're holding the button: keep holding to open setup |
| Blue, circling | Joining Wi-Fi |
| Amber, circling | On Wi-Fi, connecting to the relay |
| Red, blinking | The relay refused the username or password. Hold the button 5 s and fix them. |
| One dim white light | Ready, no game running |
| Solid colour | Whose turn it is |
| A quick white flash | Button pressed |
| Pulsing colour | That turn is over the limit |

## Troubleshooting

- **Stuck on blue:** the Wi-Fi password is wrong or the signal is weak. Check that the antenna is fitted, then hold the button for 5 s to re-enter the details. The XIAO only works with **2.4 GHz** Wi-Fi.
- **Stuck on amber:** the relay address or port is wrong, or the network blocks port 8883. The address must be the bare host name, with nothing before or after it. Some school, office and hotel networks do.
- **The app says "Waiting for the puck":** the puck isn't on, or isn't connected to the relay yet. Check that the code in the app matches the one on the setup page.
- **Guest Wi-Fi with a sign-in page** (hotels, cafés) won't work, because the puck can't get past the sign-in.
- **The ring flickers:** check the 330 Ω resistor and the capacitor, and that the ring's GND goes to battery −.
- **Battery life:** the LEDs use the most power, so lower `BRIGHTNESS` for longer play.
- **Turns get passed twice:** raise `COOLDOWN_MS`.

## Testing without the app

Any MQTT tool works, such as MQTT Explorer or MQTTX (free apps). Connect with your relay login, and put your puck code in place of `ABC123`:
- **Presses:** subscribe to `asdmtg/puck/ABC123/#`, then press the button. A message `1`, `2`, `3`… arrives on `…/press`.
- **Lights:** publish to `asdmtg/puck/ABC123/state`:
  - `255,0,0,1,0` for solid red
  - `255,0,0,2,1` for the red over-time pulse
  - `0,0,0,0,0` for no game

## Message layout (for tinkering)

| Topic | Direction | Payload |
|---|---|---|
| `asdmtg/puck/CODE/status` | puck → app | `online`, or `offline` (sent by the relay if the puck drops off). Retained. |
| `asdmtg/puck/CODE/press` | puck → app | A press counter that goes up by one each press |
| `asdmtg/puck/CODE/state` | app → puck | `red,green,blue,mode,alert`. Mode 0 = no game, 1 = turn running, 2 = over time. Retained. |
