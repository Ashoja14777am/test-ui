/* Wi-Fi AP, static files from SPIFFS, WebSocket JSON <-> settings/telemetry. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_wifi.h"
#include "esp_netif.h"
#include "esp_event.h"
#include "esp_spiffs.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "cJSON.h"
#include "config.h"
#include "settings.h"
#include "radio.h"
#include "web.h"

static httpd_handle_t srv;
static volatile uint16_t s_rpm, s_thr;
void web_set_rpm(uint16_t rpm) { s_rpm = rpm; }
void web_set_throttle(uint16_t raw) { s_thr = raw; }

/* ---------- JSON ---------- */
static char *dump(cJSON *o) { char *t = cJSON_PrintUnformatted(o); cJSON_Delete(o); return t; }
static double clampd(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }

static char *json_settings(void)
{
    cJSON *o = cJSON_CreateObject(), *v = cJSON_AddObjectToObject(o, "values");
    cJSON_AddStringToObject(o, "type", "settings");
    for (size_t i = 0; i < SETTING_COUNT; i++) cJSON_AddNumberToObject(v, SETTING_DEFS[i].key, settings_get(SETTING_DEFS[i].key));
    return dump(o);
}

/* One live message for the dashboard AND the settings page. */
static char *json_telemetry(void)
{
    telemetry_packet_t t; radio_telemetry(&t);
    bool linked = radio_linked(), imu_ok = linked && (t.flags & TF_IMU_VALID);
    cJSON *o = cJSON_CreateObject();
    cJSON_AddStringToObject(o, "page", "dashboard");
    cJSON_AddNumberToObject(o, "rpm", linked ? s_rpm : 0);
    cJSON_AddNumberToObject(o, "throttle", s_thr / 4095.0);                 /* 0..1 */
    cJSON_AddBoolToObject(o, "linked", linked);
    cJSON_AddNullToObject(o, "speed"); cJSON_AddNullToObject(o, "batteryLevel");
    cJSON_AddNullToObject(o, "groundClearance"); cJSON_AddNullToObject(o, "temperature");
    cJSON_AddNullToObject(o, "fuelLevel");

    cJSON *e = cJSON_AddObjectToObject(o, "errors");                          /* true = fault */
    cJSON_AddBoolToObject(e, "radio", !linked);
    cJSON_AddBoolToObject(e, "esc", linked && (t.flags & TF_ESC));
    cJSON_AddBoolToObject(e, "imu", linked && (t.flags & TF_IMU));
    cJSON_AddBoolToObject(e, "servo", linked && (t.flags & TF_SERVO));
    cJSON_AddBoolToObject(e, "led", linked && (t.flags & TF_LED));
    cJSON_AddBoolToObject(e, "sound", linked && (t.flags & TF_SOUND));

    cJSON *m = cJSON_AddObjectToObject(o, "imu");
    cJSON_AddBoolToObject(m, "valid", imu_ok);
    cJSON_AddNumberToObject(m, "yaw", t.yaw10 / 10.0);
    cJSON_AddNumberToObject(m, "pitch", t.pitch10 / 10.0);
    cJSON_AddNumberToObject(m, "roll", t.roll10 / 10.0);
    cJSON_AddNumberToObject(m, "gx", t.gx100 / 100.0);                        /* lateral */
    cJSON_AddNumberToObject(m, "gy", t.gy100 / 100.0);                        /* longitudinal */

    cJSON *j = cJSON_AddObjectToObject(o, "joystick");                        /* -1..1 as the receiver sees it (telemetry) */
    cJSON_AddNumberToObject(j, "x", linked ? t.joy_x / 100.0 : 0);
    cJSON_AddNumberToObject(j, "y", linked ? t.joy_y / 100.0 : 0);

    cJSON *b = cJSON_AddObjectToObject(o, "battery");
    cJSON_AddNumberToObject(b, "receiver", t.rx_mv / 1000.0);
    return dump(o);
}

static char *json_system(void)
{
    char addr[32]; const unsigned char a[] = "RCENG";
    snprintf(addr, sizeof addr, "%02X:%02X:%02X:%02X:%02X", a[0], a[1], a[2], a[3], a[4]);
    telemetry_packet_t t; radio_telemetry(&t);
    bool linked = radio_linked();
    char mem[16]; snprintf(mem, sizeof mem, "%uKB", (unsigned)(esp_get_free_heap_size() / 1024));
    cJSON *o = cJSON_CreateObject(), *s = cJSON_AddObjectToObject(o, "system");
    cJSON_AddStringToObject(s, "radioStatus", linked ? "OK" : "LOST");
    cJSON_AddStringToObject(s, "ecuStatus", !linked ? "N/A" : (t.flags & TF_ESC) ? "FAULT" : "OK");
    cJSON_AddStringToObject(s, "mpuStatus", !linked ? "N/A" : (t.flags & TF_IMU) ? "FAULT" : "OK");
    cJSON_AddStringToObject(s, "radioAddress", addr);
    cJSON_AddNumberToObject(s, "uptime", (double)(esp_timer_get_time() / 1000000));
    cJSON_AddStringToObject(s, "freeMemory", mem);
    cJSON_AddStringToObject(s, "firmwareVersion", FW_VERSION);
    return dump(o);
}

static char *json_save_state(void)
{
    static const char *N[] = {"idle", "pending", "saved", "failed"};
    cJSON *o = cJSON_CreateObject();
    cJSON_AddStringToObject(o, "type", "save_state"); cJSON_AddStringToObject(o, "state", N[radio_save_state()]);
    return dump(o);
}

static void set_from(const char *key, const cJSON *v)
{
    if (cJSON_IsBool(v)) settings_set(key, cJSON_IsTrue(v));
    else if (cJSON_IsNumber(v)) settings_set(key, v->valueint);
}

/* Messages: {action:"get"} {action:"set",key,value} {action:"set_many",values:{}} {action:"sync_save"} */
static int num(const cJSON *r, const char *k, int def)
{
    const cJSON *v = cJSON_GetObjectItemCaseSensitive(r, k);
    return cJSON_IsNumber(v) ? v->valueint : def;
}
static char *handle(const char *msg)
{
    cJSON *r = cJSON_Parse(msg); if (!r) return NULL;
    char *reply = NULL;
    const cJSON *a = cJSON_GetObjectItemCaseSensitive(r, "action");
    if (cJSON_IsString(a)) {
        if (!strcmp(a->valuestring, "get")) reply = json_settings();
        else if (!strcmp(a->valuestring, "set")) {
            const cJSON *k = cJSON_GetObjectItemCaseSensitive(r, "key");
            if (cJSON_IsString(k)) set_from(k->valuestring, cJSON_GetObjectItemCaseSensitive(r, "value"));
        } else if (!strcmp(a->valuestring, "set_many")) {
            const cJSON *it; cJSON_ArrayForEach(it, cJSON_GetObjectItemCaseSensitive(r, "values")) if (it->string) set_from(it->string, it);
            reply = json_settings();
        } else if (!strcmp(a->valuestring, "sync_save")) settings_resend_save();
    }
    cJSON_Delete(r);
    return reply;
}

/* ---------- WebSocket ---------- */
static void send_fd(int fd, const char *j)
{
    httpd_ws_frame_t f = {.type = HTTPD_WS_TYPE_TEXT, .payload = (uint8_t *)j, .len = strlen(j)};
    httpd_ws_send_frame_async(srv, fd, &f);
}
static void broadcast(char *j)
{
    if (!j) return;
    size_t n = 8; int fds[8];
    if (httpd_get_client_list(srv, &n, fds) == ESP_OK)
        for (size_t i = 0; i < n && i < 8; i++)
            if (httpd_ws_get_fd_info(srv, fds[i]) == HTTPD_WS_CLIENT_WEBSOCKET) send_fd(fds[i], j);
    free(j);
}
static esp_err_t ws_handler(httpd_req_t *req)
{
    if (req->method == HTTP_GET) return ESP_OK;                 /* handshake */
    httpd_ws_frame_t f = {.type = HTTPD_WS_TYPE_TEXT};
    esp_err_t e = httpd_ws_recv_frame(req, &f, 0);
    if (e != ESP_OK || f.len == 0 || f.len > 4096) return ESP_FAIL;
    char *m = malloc(f.len + 1); if (!m) return ESP_ERR_NO_MEM;
    f.payload = (uint8_t *)m;
    e = httpd_ws_recv_frame(req, &f, f.len);
    if (e == ESP_OK && f.type == HTTPD_WS_TYPE_TEXT) {
        m[f.len] = 0;
        char *reply = handle(m);
        if (reply) { send_fd(httpd_req_to_sockfd(req), reply); free(reply); }
    }
    free(m);
    return e;
}
static void push_task(void *arg)
{
    (void)arg; int last_save = -1, tick = 0;
    for (;;) {
        broadcast(json_telemetry());
        if (settings_take_synced()) broadcast(json_settings());   /* car sent its stored values */
        int s = radio_save_state();
        if (s != last_save) { last_save = s; broadcast(json_save_state()); }
        if (++tick % (1000 / WS_PUSH_MS) == 0) broadcast(json_system());
        vTaskDelay(pdMS_TO_TICKS(WS_PUSH_MS));
    }
}

/* ---------- static files ---------- */
static const char *mime(const char *p)
{
    static const char *T[][2] = {{".html", "text/html"}, {".css", "text/css"}, {".js", "application/javascript"},
        {".png", "image/png"}, {".jpg", "image/jpeg"}, {".webp", "image/webp"}, {".svg", "image/svg+xml"}};
    const char *e = strrchr(p, '.');
    for (size_t i = 0; e && i < sizeof T / sizeof T[0]; i++) if (!strcmp(e, T[i][0])) return T[i][1];
    return "application/octet-stream";
}
static esp_err_t static_handler(httpd_req_t *req)
{
    char uri[96], path[160];
    strlcpy(uri, req->uri, sizeof uri);
    char *q = strpbrk(uri, "?#"); if (q) *q = 0;
    if (strstr(uri, "..")) return httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "bad path");
    if (!strcmp(uri, "/")) strcpy(uri, "/index.html");
    snprintf(path, sizeof path, SPIFFS_PATH "%s", uri);
    FILE *f = fopen(path, "rb");
    if (!f) return httpd_resp_send_err(req, HTTPD_404_NOT_FOUND, "not found");
    httpd_resp_set_type(req, mime(path));
    char buf[1024]; size_t n;
    while ((n = fread(buf, 1, sizeof buf, f)) > 0) if (httpd_resp_send_chunk(req, buf, n) != ESP_OK) { fclose(f); return ESP_FAIL; }
    fclose(f);
    return httpd_resp_send_chunk(req, NULL, 0);
}

/* ---------- start ---------- */
static esp_err_t wifi_ap(void)
{
    esp_netif_init(); esp_event_loop_create_default();
    if (!esp_netif_create_default_wifi_ap()) return ESP_FAIL;
    wifi_init_config_t c = WIFI_INIT_CONFIG_DEFAULT();
    esp_err_t e = esp_wifi_init(&c); if (e != ESP_OK) return e;
    wifi_config_t ap = {0};
    strlcpy((char *)ap.ap.ssid, AP_SSID, sizeof ap.ap.ssid);
    strlcpy((char *)ap.ap.password, AP_PASSWORD, sizeof ap.ap.password);
    ap.ap.ssid_len = strlen(AP_SSID); ap.ap.channel = 1; ap.ap.max_connection = 4; ap.ap.authmode = WIFI_AUTH_WPA2_PSK;
    esp_wifi_set_mode(WIFI_MODE_AP); esp_wifi_set_config(WIFI_IF_AP, &ap);
    return esp_wifi_start();
}

esp_err_t web_start(void)
{
    esp_vfs_spiffs_conf_t fs = {.base_path = SPIFFS_PATH, .partition_label = "storage", .max_files = 8};
    esp_err_t e = esp_vfs_spiffs_register(&fs); if (e != ESP_OK) return e;
    if ((e = wifi_ap()) != ESP_OK) return e;
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.uri_match_fn = httpd_uri_match_wildcard;
    cfg.lru_purge_enable = true;          /* a phone that vanished must not block new connections */
    cfg.max_open_sockets = 7;
    cfg.stack_size = 6144;
    if ((e = httpd_start(&srv, &cfg)) != ESP_OK) return e;
    httpd_uri_t ws = {.uri = WS_URI, .method = HTTP_GET, .handler = ws_handler, .is_websocket = true};
    httpd_uri_t st = {.uri = "/*", .method = HTTP_GET, .handler = static_handler};
    httpd_register_uri_handler(srv, &ws); httpd_register_uri_handler(srv, &st);
    xTaskCreate(push_task, "ws_push", 4096, NULL, 3, NULL);
    return ESP_OK;
}
