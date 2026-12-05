#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Fields marked SAVE are stored by the receiver (FLAG_SAVE); the rest stream live. */
typedef struct {
    uint8_t driftAssist, engineSound, flutter, pneumatic, horn, carSound, turbo, batteryType; /* SAVE */
    uint8_t sensorSensitivity, joystickSensitivity, servoSpeed, servoOffset;                  /* REALTIME */
    uint8_t ledFront, ledRear, ledBrake, nightMode, ledBrightness, signal;
    uint8_t engineVolume, handbrake, batterySaver, autoLights, autoHazard, lowBatteryAlert;
    uint8_t frontSuspension, rearSuspension;
} settings_t;

typedef struct { const char *key; bool save; uint8_t min, max, def; size_t off; } setting_def_t;
extern const setting_def_t SETTING_DEFS[];
extern const size_t SETTING_COUNT;

void    settings_init(void);                 /* defaults only - the receiver stores the SAVE group */
void    settings_get_all(settings_t *out);
int     settings_get(const char *key);       /* -1 if unknown */
bool    settings_set(const char *key, int v);/* SAVE change: bump seq so it is sent with FLAG_SAVE */
uint8_t settings_save_seq(void);
void    settings_resend_save(void);          /* bump seq to re-send the SAVE block */
/* adopt what the receiver has stored (first telemetry only, and only if the user has not changed anything yet) */
void    settings_sync_from_car(uint8_t save_bits, uint8_t horn, uint8_t car_sound, uint8_t battery);
bool    settings_take_synced(void);          /* true once after a sync, so the web page can refresh */

#ifdef __cplusplus
}
#endif
