/*
 * Bolajon — bolalar elektromashinasi boshqaruv bloki (ESP32 + rele)
 *
 * Ulanish:
 *   Akkumulyator (+) ──> RELE (NO kontakt) ──> mashina pedali/kontrolleri (+)
 *   RELAY_PIN (GPIO26) ──> rele moduli IN
 *   Akkumulyator (+) ──> 100k ──┬── 33k ──> GND     (kuchlanish bo'lgich)
 *                               └──> BATTERY_PIN (GPIO34)
 *   ESP32 ni akkumulyatordan 12V->5V (DC-DC) orqali quvvatlang.
 *   Ixtiyoriy: BUZZER_PIN (GPIO27) — vaqt tugashiga 1 daqiqa qolganda signal.
 *
 * Ishlash:
 *   Har 3 soniyada serverga batareya foizini yuboradi va javobda buyruq oladi:
 *     { "data": { "on": true, "seconds_left": 534 } }
 *   on=true bo'lsa rele yoqiladi (mashina yuradi), aks holda o'chadi.
 *   XAVFSIZLIK: internet uzilsa ham qurilma qolgan soniyani o'zi sanaydi va
 *   vaqt tugaganda mashinani o'chiradi. Yoqilganda doim O'CHIQ holatda.
 *
 * Kutubxona: ArduinoJson (Library Manager orqali o'rnating), ESP32 board paketi.
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ======== SOZLAMALAR (har bir mashina uchun) ========
const char* WIFI_SSID     = "Park-WiFi";
const char* WIFI_PASSWORD = "parol";
const char* SERVER_URL    = "https://SIZNING-DOMEN.onrender.com/api/v1/iot/telemetry";
const char* DEVICE_KEY    = "IOT_DEVICE_KEY_bilan_bir_xil";   // server .env dagi IOT_DEVICE_KEY
const char* CAR_CODE      = "BM-0001";                       // mashinadagi QR kod bilan bir xil

const int RELAY_PIN   = 26;
const int BATTERY_PIN = 34;
const int BUZZER_PIN  = 27;
const bool RELAY_ACTIVE_HIGH = true;

// 12V akkumulyator: 10.5V = 0%, 12.7V = 100%. Bo'lgich: 100k / 33k
const float DIVIDER   = (100.0 + 33.0) / 33.0;
const float V_EMPTY   = 10.5;
const float V_FULL    = 12.7;

const unsigned long SEND_EVERY_MS = 3000;
// ====================================================

bool motorOn = false;
bool serverSaysOn = false;
unsigned long deadlineMs = 0;      // shu paytgacha yurishi mumkin (millis)
unsigned long lastSendMs = 0;
bool warned = false;

void setRelay(bool on) {
  motorOn = on;
  digitalWrite(RELAY_PIN, (on == RELAY_ACTIVE_HIGH) ? HIGH : LOW);
}

int batteryPercent() {
  uint32_t mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(BATTERY_PIN);
  float volts = (mv / 8.0 / 1000.0) * DIVIDER;
  int pct = (int)((volts - V_EMPTY) / (V_FULL - V_EMPTY) * 100.0);
  return constrain(pct, 0, 100);
}

void beep(int times) {
  for (int i = 0; i < times; i++) {
    digitalWrite(BUZZER_PIN, HIGH); delay(150);
    digitalWrite(BUZZER_PIN, LOW);  delay(150);
  }
}

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < 8000) delay(200);
}

// Serverga signal yuborish va buyruqni olish. Muvaffaqiyatli bo'lsa true.
bool exchange() {
  connectWifi();
  if (WiFi.status() != WL_CONNECTED) return false;

  WiFiClientSecure client;
  client.setInsecure();  // TODO: production'da setCACert(...) bilan sertifikatni tekshiring
  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(client, SERVER_URL)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", DEVICE_KEY);

  JsonDocument req;
  req["code"] = CAR_CODE;
  req["battery"] = batteryPercent();
  String body;
  serializeJson(req, body);

  int status = http.POST(body);
  if (status != 200) { http.end(); return false; }

  JsonDocument res;
  DeserializationError err = deserializeJson(res, http.getStream());
  http.end();
  if (err) return false;

  serverSaysOn = res["data"]["on"] | false;
  long secondsLeft = res["data"]["seconds_left"] | 0;
  deadlineMs = millis() + (unsigned long)secondsLeft * 1000UL;
  if (secondsLeft > 60) warned = false;
  return true;
}

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  setRelay(false);                  // yoqilganda doim o'chiq
  analogReadResolution(12);
  Serial.begin(115200);
  connectWifi();
}

void loop() {
  unsigned long now = millis();

  if (now - lastSendMs >= SEND_EVERY_MS || lastSendMs == 0) {
    lastSendMs = now;
    bool ok = exchange();
    Serial.printf("[%s] server=%s on=%d left=%lus\n", CAR_CODE, ok ? "ok" : "yo'q",
                  serverSaysOn, deadlineMs > now ? (deadlineMs - now) / 1000 : 0);
  }

  // Mahalliy taymer: server "yoq" desa VA vaqt hali tugamagan bo'lsa yuradi.
  // Internet uzilsa oxirgi buyruq + taymer ishlaydi, vaqt tugasa o'chadi.
  bool allowed = serverSaysOn && (long)(deadlineMs - now) > 0;
  if (allowed != motorOn) {
    setRelay(allowed);
    if (!allowed) beep(2);
  }

  // 1 daqiqa qolganda ogohlantirish
  if (motorOn && !warned && (long)(deadlineMs - now) < 60000) {
    warned = true;
    beep(3);
  }

  delay(50);
}
