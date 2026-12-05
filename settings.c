/* Settings table + thread-safe access. Nothing is stored here: the SAVE group lives in the receiver's NVS. */
#include <string.h>
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "protocol.h"
#include "settings.h"

#define F(n) offsetof(settings_t, n)
const setting_def_t SETTING_DEFS[] = {
    /* SAVE */
    {"driftAssist", 1, 0, 1, 0, F(driftAssist)},  {"engineSound", 1, 0, 1, 0, F(engineSound)},
    {"flutter", 1, 0, 1, 0, F(flutter)},          {"pneumatic", 1, 0, 1, 0, F(pneumatic)},
    {"horn", 1, 0, 7, 0, F(horn)},                {"carSound", 1, 0, 7, 0, F(carSound)},
    {"turbo", 1, 0, 1, 0, F(turbo)},              {"batteryType", 1, 0, 9, 1, F(batteryType)},
    /* REALTIME */
    {"sensorSensitivity", 0, 1, 10, 5, F(sensorSensitivity)},
    {"joystickSensitivity", 0, 1, 10, 7, F(joystickSensitivity)},
    {"servoSpeed", 0, 1, 10, 6, F(servoSpeed)},   {"servoOffset", 0, 0, 100, 50, F(servoOffset)},
    {"ledFront", 0, 0, 2, 0, F(ledFront)}, {"ledRear", 0, 0, 2, 0, F(ledRear)}, {"ledBrake", 0, 0, 2, 0, F(ledBrake)},
    {"nightMode", 0, 0, 1, 0, F(nightMode)},      {"ledBrightness", 0, 0, 100, 80, F(ledBrightness)},
    {"signal", 0, 0, 3, 0, F(signal)},
    {"engineVolume", 0, 0, 100, 65, F(engineVolume)}, {"handbrake", 0, 0, 1, 0, F(handbrake)},
    {"batterySaver", 0, 0, 1, 0, F(batterySaver)}, {"autoLights", 0, 0, 1, 0, F(autoLights)},
    {"autoHazard", 0, 0, 1, 0, F(autoHazard)},    {"lowBatteryAlert", 0, 0, 1, 1, F(lowBatteryAlert)},
    {"frontSuspension", 0, 6, 9, 7, F(frontSuspension)}, {"rearSuspension", 0, 6, 9, 7, F(rearSuspension)},
};
const size_t SETTING_COUNT = sizeof SETTING_DEFS / sizeof SETTING_DEFS[0];

static settings_t s; static uint8_t seq; static SemaphoreHandle_t lock;
#define FIELD(d) (((uint8_t *)&s) + (d)->off)

static const setting_def_t *find(const char *k)
{
    for (size_t i = 0; i < SETTING_COUNT; i++) if (!strcmp(SETTING_DEFS[i].key, k)) return &SETTING_DEFS[i];
    return NULL;
}

void settings_init(void)
{
    lock = xSemaphoreCreateMutex();
    for (size_t i = 0; i < SETTING_COUNT; i++) *FIELD(&SETTING_DEFS[i]) = SETTING_DEFS[i].def;
}

static bool synced_once, synced_flag;

void settings_sync_from_car(uint8_t bits, uint8_t horn, uint8_t car_sound, uint8_t battery)
{
    xSemaphoreTake(lock, portMAX_DELAY);
    if (!synced_once && seq == 0) {            /* seq != 0 means the user already changed a SAVE value */
        s.driftAssist = !!(bits & SV_DRIFT);     s.engineSound = !!(bits & SV_ENGINE_DEMO);
        s.flutter = !!(bits & SV_FLUTTER);       s.pneumatic = !!(bits & SV_PNEUMATIC);
        s.turbo = !!(bits & SV_TURBO);
        s.horn = horn <= 7 ? horn : 0;           s.carSound = car_sound <= 7 ? car_sound : 0;
        s.batteryType = battery <= 9 ? battery : 1;
        synced_flag = true;
    }
    synced_once = true;                          /* only the very first telemetry counts */
    xSemaphoreGive(lock);
}

bool settings_take_synced(void)
{
    xSemaphoreTake(lock, portMAX_DELAY); bool r = synced_flag; synced_flag = false; xSemaphoreGive(lock); return r;
}

void settings_get_all(settings_t *out) { xSemaphoreTake(lock, portMAX_DELAY); *out = s; xSemaphoreGive(lock); }

int settings_get(const char *k)
{
    const setting_def_t *d = find(k); if (!d) return -1;
    xSemaphoreTake(lock, portMAX_DELAY); int v = *FIELD(d); xSemaphoreGive(lock); return v;
}

bool settings_set(const char *k, int v)
{
    const setting_def_t *d = find(k);
    if (!d || v < d->min || v > d->max) return false;
    xSemaphoreTake(lock, portMAX_DELAY);
    bool changed = *FIELD(d) != v; *FIELD(d) = (uint8_t)v;
    if (d->save && changed) seq++;
    xSemaphoreGive(lock);
    return true;
}

uint8_t settings_save_seq(void) { xSemaphoreTake(lock, portMAX_DELAY); uint8_t v = seq; xSemaphoreGive(lock); return v; }
void settings_resend_save(void) { xSemaphoreTake(lock, portMAX_DELAY); seq++; xSemaphoreGive(lock); }
