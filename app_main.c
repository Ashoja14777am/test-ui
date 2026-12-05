#include "esp_log.h"
#include "nvs_flash.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "config.h"
#include "settings.h"
#include "radio.h"
#include "web.h"

static void radio_task(void *arg)
{
    (void)arg;
    radio_init();
    for (;;) { radio_step(); vTaskDelay(pdMS_TO_TICKS(RADIO_LOOP_MS)); }
}

void app_main(void)
{
    esp_err_t e = nvs_flash_init();                  /* Wi-Fi needs NVS; our settings are NOT stored here */
    if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) { nvs_flash_erase(); nvs_flash_init(); }
    settings_init();
    xTaskCreate(radio_task, "radio_tx", 4096, NULL, 5, NULL);   /* radio keeps running if web fails */
    if (web_start() != ESP_OK) ESP_LOGE("APP", "web start failed");
}
