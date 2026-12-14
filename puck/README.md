# Turn Puck

A one-button Wi-Fi puck for ASD-MTG. The active player slaps it to pass the turn, then hands it on. It lights up in the next player's colour and plays a short "pass" sound. If a turn runs past the limit set in the app, the puck pulses, vibrates and plays an "alert" sound.

The puck and the app don't connect to each other directly. Both connect over the internet to a free **relay** (an MQTT broker, such as HiveMQ Cloud) and pass messages through it. So the puck works with the app in any browser, Safari and the Home Screen version included. The puck and the iPad both need Wi-Fi with internet.

What's in this folder:
- `firmware/TurnPuck/`: the firmware (`TurnPuck.ino`), the relay certificates, the sounds, and the sound converter
- `case/`: the 3D-printable case (STL files to print, and the editable OpenSCAD model)
- `parts-digikey.csv`: the parts list with DigiKey part numbers

## 1. Set up the relay (once, about 10 minutes)

1. Go to **console.hivemq.cloud** and create a free account.
2. Create a cluster on the **Serverless (free)** plan.
3. Open the cluster. On its **Overview**, note the **Cluster URL**, which looks like `abc123def.s1.eu.hivemq.cloud`.
4. Under **Access Management** (sometimes called Credentials), add a username and password with permission to **publish and subscribe**. Use a long random password: anyone with it could press your puck.

The free plan allows far more connections and data than a puck and a few iPads will ever use.

## 2. Build and flash the puck

### Parts

The hardware is the same as before. See `parts-digikey.csv`, or the table below.

| Part | Notes |
|---|---|
| Seeed Studio XIAO ESP32-C3 | Wi-Fi, USB-C, and a built-in LiPo charger. **Fit the antenna it comes with**, because Wi-Fi range is poor without it. |
| Adafruit NeoPixel Ring, 24 RGB LEDs (#1586) | Plain RGB, not RGBW. |
| Adafruit Massive Arcade Button, 100 mm, **white** (#1187) | The white dome lets the ring tint the whole button. |
| Adafruit I2S Amplifier, MAX98357A (#3006) | Turns the sound data into speaker output. |
| 40 mm 4 Ω speaker: Ole Wolff OWS-4021TA-4 or Adafruit #3968 | Solder two wires to the Ole Wolff's pads. |
| Adafruit Vibrating Mini Motor Disc (#1201) | Plus a PN2222 transistor, a 1 kΩ resistor and a 1N4148 diode. |
| 3.7 V 1200 mAh LiPo with JST-PH plug | About 62 × 34 × 5 mm. Check the polarity against the XIAO's pads. |
| Mini round rocker switch, Adam Tech SW-R3-1A-A-1-2 | Snaps into a 14.4 mm hole in the case wall. In series with the battery's + lead. |
| 330 Ω resistor, 470–1000 µF capacitor | For the LED ring. |
| 4 × M3 × 8 mm screws, 4 × rubber feet about 6 mm tall | The speaker fires down through the floor, so tall feet let the sound out. |

### Wiring

```
XIAO ESP32-C3     Goes to
-------------     -------
D1  ───────────── Button (one microswitch leg)          other leg → GND
D2  ──[330 Ω]──── LED ring DIN
D3  ──[1 kΩ]───── PN2222 base      PN2222 emitter → GND
                                   PN2222 collector → motor (–)   motor (+) → 3V3
                                   1N4148 across the motor (stripe toward +)
D4  ───────────── Amp BCLK
D5  ───────────── Amp LRC
D10 ───────────── Amp DIN
3V3 ───────────── (motor +)
GND ───────────── ring GND, amp GND, button, transistor emitter

Battery + ──[switch]──┬── XIAO BAT+ pad (underside)
                      ├── LED ring 5V/VCC   (capacitor across ring VCC/GND, mind the polarity)
                      └── Amp Vin
Battery – ────────────┴── XIAO BAT– pad, ring GND, amp GND
Speaker   ───────────── Amp + and – screw terminals
```

- Leave the amp's **GAIN** and **SD** pins unconnected.
- The button uses the board's internal pull-up, so it needs no resistor.
- The XIAO only charges the battery while the switch is **on** and USB-C is plugged in.

### Flashing

1. Install the [Arduino IDE](https://www.arduino.cc/en/software).
2. In **Boards Manager**, install **esp32 by Espressif Systems** (version 3.x). If it isn't listed, add `https://espressif.github.io/arduino-esp32/package_esp32_index.json` under Preferences → Additional boards manager URLs.
3. In **Library Manager**, install these three:
   - **Adafruit NeoPixel** (by Adafruit)
   - **WiFiManager** (by tzapu)
   - **PubSubClient** (by Nick O'Leary)
4. Open `firmware/TurnPuck/TurnPuck.ino`, keeping all its files together. Choose **Tools → Board → esp32 → XIAO_ESP32C3** and the USB port.
5. Check the settings at the top (`BRIGHTNESS`, `VOLUME`, `SOUND_ON` and so on), then click **Upload**.

## 3. Connect the puck to your Wi-Fi and relay

1. Switch the puck on. With nothing saved yet, the ring circles **purple** and the puck makes its own Wi-Fi network, called **TurnPuck-** followed by its code (for example `TurnPuck-K7Q2MD`).
2. On a phone, join that network. The password is `turnpuck`. A setup page opens; if it doesn't, browse to `192.168.4.1`.
3. Tap **Configure WiFi**, pick your Wi-Fi network and type its password.
4. On the same page, fill in the relay details:
   - **Relay address:** the Cluster URL from step 1, for example `abc123def.s1.eu.hivemq.cloud`
   - **Relay port:** leave it as `8883`
   - **Relay username** and **password:** the ones you created
5. Write down **your puck code**, shown at the top of the page in bold (six letters and numbers), then tap **Save**.

The puck joins your Wi-Fi (ring circles **blue**), then connects to the relay (ring circles **amber**). It's ready when it shows **one dim light**.

To change Wi-Fi or relay details later, for example at a friend's house, **hold the button for 5 seconds**. The ring fills purple, the puck buzzes twice, and its setup network appears again. Leave the relay password blank to keep the saved one.

## 4. Connect the app

1. In ASD-MTG, tap the **gear** to open Settings, then find **Turn Puck**.
2. Enter the same **relay address**, **username** and **password**, and the **puck code**.
3. Tap **Connect puck**. When the puck is on, the status changes to **Connected**.

The app remembers these details on that device, but they're never put in backups. It reconnects by itself whenever you open it. Each iPad or phone you use needs the details entered once.

During a game, the big **Pass turn** buttons at the sides of the table disappear while the puck is connected, and come back if it goes offline.

## What the lights mean

| Ring | Meaning |
|---|---|
| Purple, circling | Setup mode: join the TurnPuck-… network from a phone |
| Blue, circling | Joining Wi-Fi |
| Amber, circling | On Wi-Fi, connecting to the relay |
| Red, blinking | The relay refused the username or password. Hold the button 5 s and fix them. |
| One dim white light | Ready, no game running |
| Solid colour | Whose turn it is |
| A quick white flash | Button press sent |
| Pulsing colour, plus buzz and sound | That turn is over the limit |

## Your own sound effects

The puck comes with two chimes: `sounds/pass.wav` and `sounds/alert.wav`. To use your own:

1. Get two WAV files. Keep the pass sound under 1 second and the alert under 4 seconds.
2. In a terminal, in the `firmware/TurnPuck` folder, run `python3 make_sounds.py my_pass.wav my_alert.wav`. This rebuilds `sounds.h`.
3. Upload `TurnPuck.ino` again.

These sounds are separate from the over-time sounds the app plays on the iPad, which come from the `sounds/` folder at the top of the repository.

## Printing the case

- Print `case/turn_puck_body.stl` open side up, and `case/turn_puck_lid.stl` as it's oriented in the file.
- PLA or PETG, 0.2 mm layers, 3 walls, 15–20 % infill, no supports.
- **Measure your button first.** Three values in `turn_puck_case.scad` are estimates: `button_hole_d` (default 30), `switch_depth` (38) and `switch_column_d` (34). Change them in OpenSCAD's Customizer, press F6, and export the STL again.

Inside: the XIAO goes at the front with its USB-C in the hole, the battery at the back between the rails, the speaker on the left facing down, the amp on the right front, and the vibration disc in its pocket at the right back. The ring sits face up in the lid's recess around the button.

## Troubleshooting

- **Stuck on blue:** the Wi-Fi password is wrong, or the signal is weak. Check that the antenna is fitted, then hold the button 5 s to re-enter the details. The XIAO only works with **2.4 GHz** Wi-Fi.
- **Stuck on amber:** the relay address or port is wrong, or the network blocks port 8883 (some school, office and hotel networks do).
- **The app says "Waiting for the puck":** the puck isn't on, or isn't on the relay yet. Check that the puck code in the app matches the one from the setup page.
- **Guest networks with a sign-in page** (hotels, cafés) won't work, because the puck can't click through the sign-in.
- **Battery life:** Wi-Fi uses more power than Bluetooth did, but the LEDs still use the most. Lower `BRIGHTNESS` for longer play.
- **Turns get passed twice:** raise `COOLDOWN_MS`.

## Testing without the app

Any MQTT tool works, such as the web client in the HiveMQ Cloud console or MQTT Explorer. Connect with your relay login, and use your puck code in place of `ABC123`:
- Subscribe to `asdmtg/puck/ABC123/#`, then press the button. A message `1`, `2`, `3`… arrives on `…/press`.
- Publish `255,0,0,1,0` to `asdmtg/puck/ABC123/state` for solid red, `255,0,0,2,1` for the red over-time pulse and alert (send `…,2,2` to alert again), and `0,0,0,0,0` for no game.

## Message layout (for tinkering)

| Topic | Direction | Payload |
|---|---|---|
| `asdmtg/puck/CODE/status` | puck → app | `online`, or `offline` (the relay sends this if the puck drops off). Retained. |
| `asdmtg/puck/CODE/press` | puck → app | A press counter that goes up by one each press |
| `asdmtg/puck/CODE/state` | app → puck | `red,green,blue,mode,alert`. Mode 0 = no game, 1 = turn running, 2 = over time; alert goes up each time the puck should alert. Retained. |
