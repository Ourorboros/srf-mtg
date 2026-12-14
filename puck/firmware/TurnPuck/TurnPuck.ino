/*
  Turn Puck firmware (Wi-Fi)
  Board:     Seeed Studio XIAO ESP32-C3  (Arduino IDE: "esp32 by Espressif Systems", version 3.x)
  Libraries (install from Library Manager):
    - Adafruit NeoPixel   (Adafruit)
    - WiFiManager         (tzapu)
    - PubSubClient        (Nick O'Leary)

  What it does
  - Joins your Wi-Fi and connects to an MQTT relay (a free HiveMQ Cloud account works).
    The ASD-MTG app connects to the same relay, and the two talk through it.
  - Press the big button: tells the app to pass the turn, with a short buzz and the "pass" sound.
  - The app tells the puck the active player's colour; the ring shows it.
  - When a turn runs long, the ring pulses, the motor vibrates and the "alert" sound plays.

  First-time setup (and changing Wi-Fi later)
  - With no Wi-Fi saved, the puck makes its own network called "TurnPuck-ABC123"
    (password: turnpuck) and the ring circles purple. Join it from a phone; a setup page opens.
  - Pick your Wi-Fi, type its password, and fill in the relay address, username and password.
    The page also shows this puck's code (the ABC123 part). Type that code into the app.
  - To get back to the setup page later, hold the button for 5 seconds.

  Ring colours when no game is running
    purple circling  setup mode, join the TurnPuck-... network
    blue circling    joining Wi-Fi
    amber circling   on Wi-Fi, connecting to the relay
    red blinking     the relay refused the username or password (hold the button 5 s to fix)
    one dim light    ready, waiting for a game

  Messages (must match the app; ABC123 is this puck's code)
    asdmtg/puck/ABC123/status  puck -> app  "online", or "offline" sent by the relay if the puck drops off
    asdmtg/puck/ABC123/press   puck -> app  press counter, e.g. "17"
    asdmtg/puck/ABC123/state   app -> puck  "r,g,b,mode,alert"
         mode 0 = no game, 1 = turn running, 2 = over time; alert goes up each time the puck should alert

  Sounds: sounds.h holds the two sounds. Make your own with
      python3 make_sounds.py my_pass.wav my_alert.wav
  then upload this sketch again.
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiManager.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include <ESP_I2S.h>
#include <Adafruit_NeoPixel.h>
#include <time.h>
#include "sounds.h"
#include "certs.h"

// ---------- Settings you may want to change ----------

const int PIN_BUTTON   = D1;   // big arcade button to GND (uses the internal pull-up)
const int PIN_LEDS     = D2;   // NeoPixel ring DIN (through a 330 ohm resistor)
const int PIN_MOTOR    = D3;   // vibration motor transistor (through a 1k resistor to its base)
const int PIN_I2S_BCLK = D4;   // MAX98357A BCLK
const int PIN_I2S_LRC  = D5;   // MAX98357A LRC
const int PIN_I2S_DIN  = D10;  // MAX98357A DIN

const int     NUM_LEDS    = 24;    // LEDs in your ring (24 for Adafruit #1586)
const uint8_t BRIGHTNESS  = 70;    // 0-255. Keep it low on battery.
const float   VOLUME      = 0.6f;  // 0.0-1.0
const bool    SOUND_ON    = true;  // false = vibrate only
const bool    PASS_SOUND  = true;  // play the "pass" sound on each press

const char*    SETUP_PASSWORD = "turnpuck";  // password of the puck's own setup network (8+ characters)
const uint16_t DEFAULT_PORT   = 8883;        // MQTT over TLS (HiveMQ Cloud)

const uint32_t DEBOUNCE_MS   = 25;
const uint32_t COOLDOWN_MS   = 900;    // ignore repeat presses for this long (stops double passes)
const uint32_t SETUP_HOLD_MS = 5000;   // hold the button this long to open the setup page
const uint32_t RETRY_MS      = 5000;   // wait between relay connection attempts

// ---------- State ----------

Adafruit_NeoPixel ring(NUM_LEDS, PIN_LEDS, NEO_GRB + NEO_KHZ800);
Preferences prefs;
WiFiManager wm;
WiFiClientSecure net;
PubSubClient mq(net);

char puckCode[7];          // e.g. "K7Q2MD", made from the chip's unique id
char topicStatus[48], topicPress[48], topicState[48];
char relayHost[96] = "", relayUser[64] = "", relayPass[64] = "", relayPortText[8] = "8883";

bool portalOpen = false;
bool savedSinceOpen = false;  // something was saved on the setup page since it opened
bool timeReady = false;
bool loginRefused = false;
uint32_t lastAttempt = 0;

uint8_t colR = 0, colG = 0, colB = 0;
uint8_t mode = 0;
long lastAlert = 0;
uint32_t pressCount = 0;

bool buttonStable = HIGH;
bool buttonRaw = HIGH;
uint32_t buttonChangedAt = 0;
uint32_t buttonDownAt = 0;
bool holdHandled = false;
uint32_t lastPressAt = 0;
uint32_t flashUntil = 0;  // white flash after a press, until the next colour arrives

// ---------- Sound (I2S amplifier, played on its own task) ----------

enum SoundId : uint8_t { SOUND_ID_PASS = 1, SOUND_ID_ALERT = 2 };

I2SClass i2s;
QueueHandle_t soundQueue = nullptr;
bool audioReady = false;

void audioTask(void*) {
  static int16_t buf[256];
  const int32_t vol = (int32_t)(VOLUME * 256.0f);
  uint8_t id;
  for (;;) {
    if (xQueueReceive(soundQueue, &id, portMAX_DELAY) != pdTRUE) continue;
    const int16_t* data = (id == SOUND_ID_ALERT) ? SOUND_ALERT : SOUND_PASS;
    size_t len = (id == SOUND_ID_ALERT) ? SOUND_ALERT_LEN : SOUND_PASS_LEN;
    for (size_t i = 0; i < len; i += 256) {
      if (uxQueueMessagesWaiting(soundQueue) > 0) break;  // a newer sound wins
      size_t n = (len - i < 256) ? (len - i) : 256;
      for (size_t k = 0; k < n; k++) buf[k] = (int16_t)(((int32_t)data[i + k] * vol) >> 8);
      i2s.write((uint8_t*)buf, n * sizeof(int16_t));
    }
    // Push silence through so the amplifier doesn't repeat the last scrap of sound.
    memset(buf, 0, sizeof(buf));
    for (int k = 0; k < 8; k++) i2s.write((uint8_t*)buf, sizeof(buf));
  }
}

void setupAudio() {
  i2s.setPins(PIN_I2S_BCLK, PIN_I2S_LRC, PIN_I2S_DIN);
  if (!i2s.begin(I2S_MODE_STD, SOUND_RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO)) return;
  soundQueue = xQueueCreate(2, sizeof(uint8_t));
  if (soundQueue == nullptr) return;
  xTaskCreate(audioTask, "audio", 4096, nullptr, 2, nullptr);
  audioReady = true;
}

void playSound(SoundId id) {
  if (!SOUND_ON || !audioReady) return;
  uint8_t v = id;
  xQueueSend(soundQueue, &v, 0);
}

// ---------- Vibration patterns (non-blocking) ----------

struct Step { uint16_t ms; bool motor; };  // ms = 0 ends the pattern

const Step BUZZ_PRESS[] = { {45, true}, {0, false} };
const Step BUZZ_ALERT[] = { {220, true}, {120, false}, {220, true}, {120, false}, {420, true}, {0, false} };
const Step BUZZ_HOLD[]  = { {80, true}, {80, false}, {80, true}, {0, false} };

const Step* pattern = nullptr;
int patternIndex = 0;
uint32_t stepStarted = 0;

void vibrate(const Step* steps) {
  pattern = steps;
  patternIndex = 0;
  stepStarted = millis();
  digitalWrite(PIN_MOTOR, pattern[0].motor ? HIGH : LOW);
}

void updateVibration(uint32_t now) {
  if (!pattern) return;
  if (now - stepStarted < pattern[patternIndex].ms) return;
  patternIndex++;
  if (pattern[patternIndex].ms == 0) { pattern = nullptr; digitalWrite(PIN_MOTOR, LOW); return; }
  stepStarted = now;
  digitalWrite(PIN_MOTOR, pattern[patternIndex].motor ? HIGH : LOW);
}

// ---------- Puck code, saved settings and the setup page ----------

void makePuckCode() {
  // Six characters from the chip's unique id, skipping look-alikes (0/O, 1/I/L).
  const char* letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  uint64_t id = ESP.getEfuseMac();
  for (int i = 0; i < 6; i++) { puckCode[i] = letters[id % 31]; id /= 31; }
  puckCode[6] = '\0';
  snprintf(topicStatus, sizeof(topicStatus), "asdmtg/puck/%s/status", puckCode);
  snprintf(topicPress,  sizeof(topicPress),  "asdmtg/puck/%s/press",  puckCode);
  snprintf(topicState,  sizeof(topicState),  "asdmtg/puck/%s/state",  puckCode);
}

void loadSettings() {
  prefs.begin("puck", true);
  prefs.getString("host", relayHost, sizeof(relayHost));
  prefs.getString("user", relayUser, sizeof(relayUser));
  prefs.getString("pass", relayPass, sizeof(relayPass));
  snprintf(relayPortText, sizeof(relayPortText), "%u", prefs.getUShort("port", DEFAULT_PORT));
  prefs.end();
}

// Setup page fields (WiFiManager shows these under the Wi-Fi choice).
char codeHtml[220];
WiFiManagerParameter pInfo(codeHtml);
WiFiManagerParameter pHost("host", "Relay address (e.g. abc123.s1.eu.hivemq.cloud)", "", 95);
WiFiManagerParameter pPort("port", "Relay port", "8883", 6);
WiFiManagerParameter pUser("user", "Relay username", "", 63);
WiFiManagerParameter pPass("pass", "Relay password", "", 63, "type='password'");

void saveSettings() {
  strlcpy(relayHost, pHost.getValue(), sizeof(relayHost));
  strlcpy(relayUser, pUser.getValue(), sizeof(relayUser));
  if (strlen(pPass.getValue()) > 0) strlcpy(relayPass, pPass.getValue(), sizeof(relayPass));  // blank keeps the old one
  // Accept a pasted address like "mqtts://abc.hivemq.cloud:8883/": keep just the host name.
  char* p = strstr(relayHost, "://"); if (p) memmove(relayHost, p + 3, strlen(p + 3) + 1);
  p = strchr(relayHost, '/'); if (p) *p = '\0';
  p = strchr(relayHost, ':'); if (p) *p = '\0';
  uint16_t port = (uint16_t)atoi(pPort.getValue()); if (port == 0) port = DEFAULT_PORT;
  snprintf(relayPortText, sizeof(relayPortText), "%u", port);

  prefs.begin("puck", false);
  prefs.putString("host", relayHost);
  prefs.putString("user", relayUser);
  prefs.putString("pass", relayPass);
  prefs.putUShort("port", port);
  prefs.end();
  loginRefused = false;
  lastAttempt = 0;
  savedSinceOpen = true;
  mq.disconnect();
}

void setupPortal() {
  snprintf(codeHtml, sizeof(codeHtml),
    "<p style='font-size:1.1em'>Your puck code: <b style='font-size:1.4em;letter-spacing:.1em'>%s</b><br>"
    "Type this code into ASD-MTG under Settings, Turn Puck.</p>", puckCode);
  pHost.setValue(relayHost, 95);
  pPort.setValue(relayPortText, 6);
  pUser.setValue(relayUser, 63);
  wm.addParameter(&pInfo);
  wm.addParameter(&pHost);
  wm.addParameter(&pPort);
  wm.addParameter(&pUser);
  wm.addParameter(&pPass);
  wm.setSaveParamsCallback(saveSettings);
  wm.setSaveConfigCallback(saveSettings);
  wm.setTitle("Turn Puck setup");
  wm.setConfigPortalBlocking(false);   // keep the ring and button working while the page is open
  wm.setConfigPortalTimeout(0);
  wm.setBreakAfterConfig(true);        // save the relay details even if the Wi-Fi test fails
}

void openSetupPage() {
  char ap[24];
  snprintf(ap, sizeof(ap), "TurnPuck-%s", puckCode);
  mq.disconnect();
  savedSinceOpen = false;
  wm.startConfigPortal(ap, SETUP_PASSWORD);
  portalOpen = true;
}

// ---------- Relay (MQTT over TLS) ----------

void onRelayMessage(char* topic, byte* payload, unsigned int len) {
  if (strcmp(topic, topicState) != 0) return;
  char text[40];
  len = len < sizeof(text) - 1 ? len : sizeof(text) - 1;
  memcpy(text, payload, len);
  text[len] = '\0';

  int r = 0, g = 0, b = 0, m = 0; long alert = 0;
  if (sscanf(text, "%d,%d,%d,%d,%ld", &r, &g, &b, &m, &alert) < 4) return;
  bool colourChanged = (r != colR || g != colG || b != colB);
  colR = constrain(r, 0, 255); colG = constrain(g, 0, 255); colB = constrain(b, 0, 255);
  mode = constrain(m, 0, 2);
  if (colourChanged) flashUntil = 0;
  if (mode == 2 && alert != 0 && alert != lastAlert) {
    vibrate(BUZZ_ALERT);
    playSound(SOUND_ID_ALERT);
  }
  lastAlert = alert;
}

void keepRelay(uint32_t now) {
  if (portalOpen || WiFi.status() != WL_CONNECTED || relayHost[0] == '\0') return;

  // TLS needs the right date to check the relay's certificate.
  if (!timeReady) {
    static bool asked = false;
    if (!asked) { configTime(0, 0, "pool.ntp.org", "time.nist.gov"); asked = true; }
    if (time(nullptr) < 1700000000) return;
    timeReady = true;
  }

  if (mq.connected()) { mq.loop(); return; }
  if (loginRefused || (lastAttempt != 0 && now - lastAttempt < RETRY_MS)) return;
  lastAttempt = now;
  mode = 0;

  char clientId[24];
  snprintf(clientId, sizeof(clientId), "turnpuck-%s", puckCode);
  mq.setServer(relayHost, (uint16_t)atoi(relayPortText));
  if (mq.connect(clientId, relayUser, relayPass, topicStatus, 0, true, "offline", true)) {
    mq.publish(topicStatus, "online", true);
    mq.subscribe(topicState);
  } else if (mq.state() == MQTT_CONNECT_BAD_CREDENTIALS || mq.state() == MQTT_CONNECT_UNAUTHORIZED) {
    loginRefused = true;  // don't hammer the relay with a wrong password
  }
}

// ---------- LEDs ----------

uint8_t scale(uint8_t v, uint8_t level) { return (uint16_t)v * level / 255; }

void fill(uint8_t r, uint8_t g, uint8_t b) {
  for (int i = 0; i < NUM_LEDS; i++) ring.setPixelColor(i, ring.Color(r, g, b));
}

void chase(uint32_t now, uint8_t r, uint8_t g, uint8_t b) {
  ring.clear();
  int lead = (now / 70) % NUM_LEDS;
  ring.setPixelColor(lead, ring.Color(r, g, b));
  ring.setPixelColor((lead + NUM_LEDS - 1) % NUM_LEDS, ring.Color(r / 4, g / 4, b / 4));
}

void drawLeds(uint32_t now) {
  bool holding = (buttonStable == LOW && !holdHandled && now - buttonDownAt > 1500);
  if (holding) {
    // Holding toward setup: fill the ring as a countdown.
    int lit = (int)((now - buttonDownAt) * NUM_LEDS / SETUP_HOLD_MS);
    ring.clear();
    for (int i = 0; i < lit && i < NUM_LEDS; i++) ring.setPixelColor(i, ring.Color(110, 0, 160));
  } else if (now < flashUntil) {
    fill(160, 160, 160);
  } else if (portalOpen) {
    chase(now, 110, 0, 160);                       // setup mode
  } else if (WiFi.status() != WL_CONNECTED) {
    chase(now, 0, 40, 160);                        // joining Wi-Fi
  } else if (loginRefused) {
    if ((now / 600) % 2) fill(120, 0, 0); else ring.clear();
  } else if (!mq.connected()) {
    chase(now, 170, 90, 0);                        // connecting to the relay
  } else if (mode == 0) {
    ring.clear();
    ring.setPixelColor(0, ring.Color(30, 30, 30)); // ready
  } else if (mode == 1) {
    fill(colR, colG, colB);
  } else {
    float phase = (now % 1200) / 1200.0f;          // over time: breathe the player's colour
    float wave = 0.5f - 0.5f * cosf(phase * 6.2832f);
    uint8_t level = 40 + (uint8_t)(215 * wave);
    fill(scale(colR, level), scale(colG, level), scale(colB, level));
  }
  ring.show();
}

// ---------- Button ----------

void onPress(uint32_t now) {
  if (now - lastPressAt < COOLDOWN_MS) return;
  lastPressAt = now;
  vibrate(BUZZ_PRESS);
  if (!mq.connected()) return;  // nothing to tell yet

  char text[12];
  snprintf(text, sizeof(text), "%lu", (unsigned long)++pressCount);
  mq.publish(topicPress, text, false);
  if (PASS_SOUND) playSound(SOUND_ID_PASS);
  flashUntil = now + 600;  // cleared early when the next player's colour arrives
}

void readButton(uint32_t now) {
  bool raw = digitalRead(PIN_BUTTON);
  if (raw != buttonRaw) { buttonRaw = raw; buttonChangedAt = now; }
  if (now - buttonChangedAt >= DEBOUNCE_MS && raw != buttonStable) {
    buttonStable = raw;
    if (buttonStable == LOW) { buttonDownAt = now; holdHandled = false; onPress(now); }
  }
  // Long hold: open the setup page.
  if (buttonStable == LOW && !holdHandled && now - buttonDownAt >= SETUP_HOLD_MS) {
    holdHandled = true;
    vibrate(BUZZ_HOLD);
    if (!portalOpen) openSetupPage();
  }
}

// ---------- Main ----------

void setup() {
  pinMode(PIN_BUTTON, INPUT_PULLUP);
  pinMode(PIN_MOTOR, OUTPUT);
  digitalWrite(PIN_MOTOR, LOW);

  ring.begin();
  ring.setBrightness(BRIGHTNESS);
  ring.clear();
  ring.show();

  setupAudio();
  makePuckCode();
  loadSettings();

  net.setCACert(ROOT_CAS);
  net.setHandshakeTimeout(15);
  mq.setCallback(onRelayMessage);
  mq.setKeepAlive(30);
  mq.setSocketTimeout(10);
  mq.setBufferSize(512);

  WiFi.mode(WIFI_STA);
  setupPortal();
  char ap[24];
  snprintf(ap, sizeof(ap), "TurnPuck-%s", puckCode);
  // Joins saved Wi-Fi; with none saved (or no relay set), opens the setup network instead.
  if (relayHost[0] == '\0') {
    wm.startConfigPortal(ap, SETUP_PASSWORD);
    portalOpen = true;
  } else if (!wm.autoConnect(ap, SETUP_PASSWORD)) {
    portalOpen = true;  // autoConnect started the setup network
  }
}

void loop() {
  uint32_t now = millis();

  if (portalOpen) {
    wm.process();
    // Close setup once something was saved, Wi-Fi works and a relay is filled in.
    if (savedSinceOpen && WiFi.status() == WL_CONNECTED && relayHost[0] != '\0') {
      wm.stopConfigPortal();
      portalOpen = false;
    }
  }

  keepRelay(now);
  readButton(now);
  updateVibration(now);
  drawLeds(now);
  delay(5);
}
