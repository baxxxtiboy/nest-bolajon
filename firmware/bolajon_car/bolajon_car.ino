/*
 * Bolajon — bolalar elektromashinasi boshqaruv bloki (ESP32)
 *
 * IKKI XIL ULASH (HAS_DRIVE):
 *
 * A) HAS_DRIVE = true — telefondan (pult) haydash mumkin:
 *   Akkumulyator (+) -> SAQLAGICH (30A) -> RELE (NO) -> ikkala BTS7960 ning B+ si
 *   RELAY_PIN (26) -> rele moduli IN (umumiy quvvat)
 *   1-BTS7960 (yurish motori):  RPWM=25  LPWM=14   R_EN,L_EN=5V
 *   2-BTS7960 (rul motori):     RPWM=32  LPWM=33   R_EN,L_EN=5V
 *   Pedal tugmasi:      PEDAL_PIN (18) <-> GND   (bosilganda ulanadi)
 *   Oldinga/orqaga:     BACK_PIN (19)  <-> GND   (orqaga holatida ulanadi)
 *   Pedal simlari endi motorga EMAS, faqat ESP32 ga boradi.
 *   PWM oyoqlariga 10k rezistorni GND ga ulang: ESP32 yonayotganda motor qimirlamaydi.
 *
 * B) HAS_DRIVE = false — faqat rele (eski ulash): mashina yoqiladi/o'chadi,
 *   bola pedal bilan o'zi haydaydi, pultda faqat STOP ishlaydi.
 *   Akkumulyator (+) -> RELE (NO) -> mashina pedali/kontrolleri (+)
 *
 * Ikkalasida ham:
 *   Akkumulyator (+) -> 100k -+- 33k -> GND ;  o'rtasi -> BATTERY_PIN (34)
 *   ESP32 quvvati: akkumulyatordan 12V->5V (DC-DC). Hamma GND umumiy.
 *   BUZZER_PIN (27) — ixtiyoriy.
 *
 * XAVFSIZLIK (alohida vazifa — safetyTask, tarmoq qotsa ham har 20 ms ishlaydi):
 *   - yoqilganda doim O'CHIQ;
 *   - pultdan 0,5 s buyruq kelmasa motor to'xtaydi;
 *   - aloqa uzilsa pult rejimida motor to'xtaydi;
 *   - paket vaqtini qurilmaning o'zi sanaydi va vaqtida o'chiradi;
 *   - tezlik asta oshadi, orqaga yurish sekin;
 *   - loop() 15 s qotib qolsa, ESP32 o'zi qayta yonadi (o'chiq holatda).
 *
 * Kutubxonalar (Library Manager): ArduinoJson, "WebSockets" (Markus Sattler).
 * Board: "esp32" 3.x. Birinchi sinovda g'ildiraklar YERDAN KO'TARILGAN bo'lsin!
 */

#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <esp_task_wdt.h>

// ======== SOZLAMALAR (har bir mashina uchun) ========
const char* WIFI_SSID     = "Park-WiFi";
const char* WIFI_PASSWORD = "parol";
const char* SERVER_HOST   = "nest-bolajon.onrender.com";   // https:// siz
const char* DEVICE_KEY    = "IOT_DEVICE_KEY_bilan_bir_xil"; // server bilan bir xil
const char* CAR_CODE      = "BM-0001";                      // mashinadagi QR bilan bir xil

const bool HAS_DRIVE = true;       // BTS7960 bloklari ulanganmi
const bool RELAY_ACTIVE_HIGH = true;
const int  PEDAL_SPEED = 60;       // bola haydaganda tezlik, % (pult tezligini server beradi)
const int  STEER_POWER = 70;       // rul motorining eng katta kuchi, %

const int RELAY_PIN = 26, BATTERY_PIN = 34, BUZZER_PIN = 27;
const int DRIVE_F = 25, DRIVE_B = 14;   // yurish: oldinga / orqaga
const int STEER_R = 32, STEER_L = 33;   // rul: o'ngga / chapga
const int PEDAL_PIN = 18, BACK_PIN = 19;

// 12V akkumulyator: 10.5V = 0%, 12.7V = 100%. Bo'lgich: 100k / 33k
const float DIVIDER = (100.0 + 33.0) / 33.0;
const float V_EMPTY = 10.5, V_FULL = 12.7;

const uint32_t SEND_EVERY_MS = 3000;
const uint32_t DEADMAN_MS    = 500;   // shuncha vaqt buyruq bo'lmasa - STOP
const uint32_t STEER_HOLD_MS = 3000;  // rul motori uzluksiz ishlaydigan eng ko'p vaqt
const uint32_t TICK_MS       = 20;
const int      RAMP_UP       = 3;     // har 20 ms da % (0 -> 60% taxminan 0,4 s)
// ====================================================

WebSocketsClient ws;
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

// Tarmoq (loop) yozadi, safetyTask o'qiydi
struct Shared {
  bool on = false;          // server: sayr yoniq
  bool remote = false;      // true: pult, false: pedal
  bool online = false;
  uint32_t stateMs = 0;     // seconds_left olingan payt
  uint32_t leftMs = 0;
  int x = 0, y = 0;
  uint32_t cmdMs = 0;
} shared;

volatile int beeps = 0;
uint32_t lastSendMs = 0;

// Bir yo'nalishda PWM; ikkinchi oyoq doim 0
void drivePair(int pinA, int pinB, int percent) {
  percent = constrain(percent, -100, 100);
  int duty = abs(percent) * 255 / 100;
  if (percent >= 0) { analogWrite(pinB, 0); analogWrite(pinA, duty); }
  else              { analogWrite(pinA, 0); analogWrite(pinB, duty); }
}

void setRelay(bool on) {
  digitalWrite(RELAY_PIN, (on == RELAY_ACTIVE_HIGH) ? HIGH : LOW);
}

// Motorlarni faqat shu vazifa boshqaradi
void safetyTask(void*) {
  int speedNow = 0;
  uint32_t steerSince = 0;
  bool wasAllowed = false, warned = false;

  for (;;) {
    Shared s;
    portENTER_CRITICAL(&mux);
    s = shared;
    portEXIT_CRITICAL(&mux);
    uint32_t now = millis();

    uint32_t passed = now - s.stateMs;
    uint32_t left = passed < s.leftMs ? s.leftMs - passed : 0;
    bool allowed = s.on && left > 0;

    int wantSpeed = 0, wantSteer = 0;
    if (allowed && HAS_DRIVE) {
      if (s.remote) {
        if (s.online && now - s.cmdMs < DEADMAN_MS) { wantSpeed = s.y; wantSteer = s.x; }
      } else if (digitalRead(PEDAL_PIN) == LOW) {
        wantSpeed = digitalRead(BACK_PIN) == LOW ? -PEDAL_SPEED / 2 : PEDAL_SPEED;
      }
    }

    if (HAS_DRIVE) {
      // To'xtash darhol, tezlanish asta. Yo'nalish almashsa avval 0 dan o'tadi.
      if (wantSpeed == 0 || (long)wantSpeed * speedNow < 0) speedNow = 0;
      else if (abs(wantSpeed) < abs(speedNow)) speedNow = wantSpeed;
      else speedNow += constrain(wantSpeed - speedNow, -RAMP_UP, RAMP_UP);
      drivePair(DRIVE_F, DRIVE_B, speedNow);

      // Rul chetiga tiralib qolsa motor kuymasin
      if (abs(wantSteer) < 15) { wantSteer = 0; steerSince = now; }
      else if (now - steerSince > STEER_HOLD_MS) wantSteer = 0;
      drivePair(STEER_R, STEER_L, wantSteer * STEER_POWER / 100);
    }

    setRelay(allowed);
    if (wasAllowed && !allowed) beeps = 2;
    wasAllowed = allowed;

    // 1 daqiqa qolganda ogohlantirish
    if (left > 60000) warned = false;
    else if (allowed && !warned) { warned = true; beeps = 3; }

    vTaskDelay(pdMS_TO_TICKS(TICK_MS));
  }
}

int batteryPercent() {
  uint32_t mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(BATTERY_PIN);
  float volts = (mv / 8.0 / 1000.0) * DIVIDER;
  return constrain((int)((volts - V_EMPTY) / (V_FULL - V_EMPTY) * 100.0), 0, 100);
}

void onMessage(const uint8_t* payload, size_t len) {
  JsonDocument m;
  if (deserializeJson(m, payload, len)) return;
  const char* t = m["t"] | "";
  uint32_t now = millis();

  if (!strcmp(t, "d")) {
    int x = constrain(m["x"] | 0, -100, 100);
    int y = constrain(m["y"] | 0, -100, 100);
    portENTER_CRITICAL(&mux);
    shared.x = x; shared.y = y; shared.cmdMs = now;
    portEXIT_CRITICAL(&mux);
  } else if (!strcmp(t, "state")) {
    bool on = m["on"] | false;
    bool remote = m["remote"] | false;
    // Bir sayr eng ko'pi 60 daqiqa: xato son kelsa ham chegaradan oshmaydi
    uint32_t left = constrain(m["seconds_left"] | 0, 0, 2 * 3600) * 1000UL;
    portENTER_CRITICAL(&mux);
    shared.on = on; shared.leftMs = left; shared.stateMs = now;
    if (shared.remote != remote) { shared.remote = remote; shared.x = shared.y = 0; }
    portEXIT_CRITICAL(&mux);
  }
}

void sendTelemetry() {
  JsonDocument m;
  m["t"] = "tel";
  m["battery"] = batteryPercent();
  String body;
  serializeJson(m, body);
  ws.sendTXT(body);
}

void onWsEvent(WStype_t type, uint8_t* payload, size_t len) {
  if (type == WStype_CONNECTED || type == WStype_DISCONNECTED) {
    portENTER_CRITICAL(&mux);
    shared.online = type == WStype_CONNECTED;
    shared.x = shared.y = 0;
    portEXIT_CRITICAL(&mux);
    if (type == WStype_CONNECTED) lastSendMs = 0;  // darhol signal
    Serial.printf("[%s] server %s\n", CAR_CODE, type == WStype_CONNECTED ? "ulandi" : "uzildi");
  } else if (type == WStype_TEXT) {
    onMessage(payload, len);
  }
}

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  setRelay(false);                       // yoqilganda doim o'chiq
  if (HAS_DRIVE) {
    for (int pin : {DRIVE_F, DRIVE_B, STEER_R, STEER_L}) {
      pinMode(pin, OUTPUT);
      digitalWrite(pin, LOW);
    }
    pinMode(PEDAL_PIN, INPUT_PULLUP);
    pinMode(BACK_PIN, INPUT_PULLUP);
  }
  pinMode(BUZZER_PIN, OUTPUT);
  analogReadResolution(12);
  Serial.begin(115200);

  xTaskCreatePinnedToCore(safetyTask, "safety", 4096, nullptr, 5, nullptr, 1);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.setSleep(false);                  // pult kechikmasin
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  static String path = String("/ws/device?code=") + CAR_CODE + "&drive=" + (HAS_DRIVE ? "1" : "0");
  static String header = String("X-Device-Key: ") + DEVICE_KEY;
  // TODO: production'da beginSslWithCA(...) bilan server sertifikatini tekshiring
  ws.beginSSL(SERVER_HOST, 443, path.c_str());
  ws.setExtraHeaders(header.c_str());
  ws.onEvent(onWsEvent);
  ws.setReconnectInterval(2000);
  ws.enableHeartbeat(5000, 2500, 2);     // "jim" uzilgan aloqani ham sezadi

  esp_task_wdt_config_t wdt = {};
  wdt.timeout_ms = 15000;
  wdt.trigger_panic = true;
  esp_task_wdt_reconfigure(&wdt);
  esp_task_wdt_add(nullptr);
}

// Signal tovushi: loop'ni to'xtatib qo'ymaydi
void buzzer() {
  static uint32_t at = 0;
  static bool high = false;
  if (millis() - at < 150) return;
  if (high) { high = false; digitalWrite(BUZZER_PIN, LOW); at = millis(); }
  else if (beeps > 0) { beeps = beeps - 1; high = true; digitalWrite(BUZZER_PIN, HIGH); at = millis(); }
}

void loop() {
  esp_task_wdt_reset();
  if (WiFi.status() == WL_CONNECTED) ws.loop();

  uint32_t now = millis();
  if (ws.isConnected() && (lastSendMs == 0 || now - lastSendMs >= SEND_EVERY_MS)) {
    lastSendMs = now ? now : 1;
    sendTelemetry();
  }
  buzzer();
  delay(2);
}
