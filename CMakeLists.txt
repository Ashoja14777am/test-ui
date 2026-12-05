idf_component_register(SRCS "app_main.c" "radio.cpp" "settings.c" "web.c" INCLUDE_DIRS "."
    REQUIRES nvs_flash esp_wifi esp_netif esp_event esp_http_server spiffs json driver esp_adc esp_timer mirf)
