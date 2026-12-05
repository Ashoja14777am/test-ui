#pragma once
#include <stdint.h>
#include "esp_err.h"
#ifdef __cplusplus
extern "C" {
#endif
esp_err_t web_start(void);              /* Wi-Fi AP + SPIFFS + HTTP + WebSocket */
void web_set_rpm(uint16_t rpm);         /* called by the radio task */
void web_set_throttle(uint16_t raw);
#ifdef __cplusplus
}
#endif
