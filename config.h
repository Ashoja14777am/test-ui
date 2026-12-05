#pragma once
#define THROTTLE_ADC_CHANNEL ADC1_CHANNEL_0   /* GPIO36 */
#define AP_SSID        "esp32"
#define AP_PASSWORD    "123456789"
#define SPIFFS_PATH    "/spiffs"
#define WS_URI         "/ws"
#define RADIO_LOOP_MS  25
#define RADIO_CHANNEL  76
#define SAVE_MAX_TRIES 20        /* SAVE packets sent per change before giving up (every 2nd cycle = ~1 s) */
#define WS_PUSH_MS     200
#define FW_VERSION     "v2.2"
