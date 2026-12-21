/*
  Turn Puck firmware (Wi-Fi)
  Board:     Seeed Studio XIAO ESP32-C3  (Arduino IDE: "esp32 by Espressif Systems", version 3.x)
  Libraries (install from Library Manager):
    - Adafruit NeoPixel   (Adafruit)
    - WiFiManager         (tzapu)
    - PubSubClient        (Nick O'Leary)

  What it does
  - Joins your Wi-Fi and connects to an MQTT relay (a free EMQX Serverless account works).
    The ASD-MTG app connects to the same relay, and the two talk through it.
  - Press the big button: tells the app to pass the turn. The ring flashes white.
  - The app tells the puck the active player's colour; the ring shows it.
  - When a turn runs long, the ring pulses. (Timing and sounds are handled by the app.)

  First-time setup (and changing Wi-Fi later)
  - With no Wi-Fi saved, the puck makes its own network called "TurnPuck-ABC123"
    (password: turnpuck) and the ring circles purple. Join it from a phone; a setup page opens.
  - Pick your Wi-Fi, type its password, and fill in the relay address, username and password.
    The page also shows this puck's code (the ABC123 part). Type that code into the app.
  - To get back to the setup page later, hold the button for 5 seconds (the ring fills purple).

  Status messages: open Tools -> Serial Monitor at 115200 baud (with "USB CDC On Boot: Enabled")
  to see what the puck is doing, such as why it can't reach the relay.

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
         (this puck just pulses the ring when over time)
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiManager.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include <Adafruit_NeoPixel.h>
#include <time.h>
#include "certs.h"

// ---------- Settings you may want to change ----------

const int PIN_BUTTON   = D1;   // big arcade button to GND (uses the internal pull-up)
const int PIN_LEDS     = D2;   // NeoPixel ring DIN (through a 330 ohm resistor)

const int     NUM_LEDS    = 24;    // LEDs in your ring (24 for Adafruit #1586)
const uint8_t BRIGHTNESS  = 70;    // 0-255. Keep it low on battery.

const char*    SETUP_PASSWORD = "turnpuck";  // password of the puck's own setup network (8+ characters)
const uint16_t DEFAULT_PORT   = 8883;        // MQTT over TLS (EMQX Serverless and HiveMQ Cloud)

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

// ---------- Status messages (Serial Monitor, 115200 baud) ----------

#define LOG(...) do { Serial.printf(__VA_ARGS__); Serial.print("\n"); } while (0)

const char* relayStateText(int st) {
  switch (st) {
    case -4: return "the relay stopped answering (timeout)";
    case -3: return "the connection dropped";
    case -2: return "couldn't open a secure connection (wrong address or port, port blocked, or certificate not trusted)";
    case -1: return "disconnected";
    case 1:  return "the relay doesn't support this MQTT version";
    case 2:  return "the relay rejected the client id";
    case 3:  return "the relay is unavailable";
    case 4:  return "wrong username or password";
    case 5:  return "not authorised (check the user's permissions)";
    default: return "unknown problem";
  }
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
WiFiManagerParameter pHost("host", "Relay address (e.g. abc123.ala.us-east-1.emqxsl.com)", "", 95);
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
  LOG("Setup page open: join Wi-Fi \"%s\" (password %s), then go to 192.168.4.1", ap, SETUP_PASSWORD);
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
  lastAlert = alert;  // over time just pulses the ring; the app plays the sound
}

void keepRelay(uint32_t now) {
  static bool wifiLogged = false;
  if (WiFi.status() != WL_CONNECTED) { wifiLogged = false; }
  if (portalOpen || WiFi.status() != WL_CONNECTED || relayHost[0] == '\0') return;
  if (!wifiLogged) { LOG("Wi-Fi connected, IP address %s", WiFi.localIP().toString().c_str()); wifiLogged = true; }

  // TLS needs the right date to check the relay's certificate.
  if (!timeReady) {
    static bool asked = false;
    static uint32_t askedAt = 0, lastNote = 0;
    if (!asked) { configTime(0, 0, "pool.ntp.org", "time.nist.gov", "time.google.com"); asked = true; askedAt = now; LOG("Setting the clock from the internet..."); }
    if (time(nullptr) < 1700000000) {
      if (now - askedAt < 30000) {
        if (now - lastNote > 5000) { LOG("Still waiting for the clock (some networks block time servers)"); lastNote = now; }
        return;
      }
      LOG("Clock not set after 30 s; trying the relay anyway");
    } else {
      LOG("Clock set");
    }
    timeReady = true;
  }

  if (mq.connected()) { mq.loop(); return; }
  if (loginRefused || (lastAttempt != 0 && now - lastAttempt < RETRY_MS)) return;
  lastAttempt = now;
  mode = 0;

  char clientId[24];
  snprintf(clientId, sizeof(clientId), "turnpuck-%s", puckCode);
  mq.setServer(relayHost, (uint16_t)atoi(relayPortText));
  LOG("Connecting to relay %s port %s as user \"%s\"...", relayHost, relayPortText, relayUser);
  if (mq.connect(clientId, relayUser, relayPass, topicStatus, 0, true, "offline", true)) {
    mq.publish(topicStatus, "online", true);
    mq.subscribe(topicState);
    LOG("Connected to the relay. Puck code %s is online.", puckCode);
  } else {
    int st = mq.state();
    char tlsError[120] = "";
    net.lastError(tlsError, sizeof(tlsError));
    LOG("Relay connection failed: %s (code %d)", relayStateText(st), st);
    if (tlsError[0]) LOG("  Secure connection detail: %s", tlsError);
    if (st == MQTT_CONNECT_BAD_CREDENTIALS || st == MQTT_CONNECT_UNAUTHORIZED) {
      loginRefused = true;  // don't hammer the relay with a wrong password
      LOG("  Hold the button for 5 s to fix the username or password.");
    } else {
      LOG("  Trying again in %lu s", (unsigned long)(RETRY_MS / 1000));
    }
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
  flashUntil = now + 250;       // quick white flash so the press is felt even when offline
  if (!mq.connected()) return;  // nothing to tell yet

  char text[12];
  snprintf(text, sizeof(text), "%lu", (unsigned long)++pressCount);
  mq.publish(topicPress, text, false);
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
    if (!portalOpen) openSetupPage();
  }
}

// ---------- Main ----------

void setup() {
  Serial.begin(115200);
  delay(300);
  pinMode(PIN_BUTTON, INPUT_PULLUP);

  ring.begin();
  ring.setBrightness(BRIGHTNESS);
  ring.clear();
  ring.show();

  makePuckCode();
  loadSettings();
  LOG("");
  LOG("Turn Puck starting. Puck code: %s", puckCode);
  LOG("Saved relay: %s port %s user \"%s\"", relayHost[0] ? relayHost : "(none)", relayPortText, relayUser);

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
    LOG("No relay saved yet: setup page open. Join Wi-Fi \"%s\" (password %s), then go to 192.168.4.1", ap, SETUP_PASSWORD);
    wm.startConfigPortal(ap, SETUP_PASSWORD);
    portalOpen = true;
  } else if (!wm.autoConnect(ap, SETUP_PASSWORD)) {
    LOG("Couldn't join the saved Wi-Fi: setup page open. Join \"%s\" (password %s)", ap, SETUP_PASSWORD);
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
      LOG("Setup saved, leaving setup mode");
    }
  }

  keepRelay(now);
  readButton(now);
  drawLeds(now);
  delay(5);
}
