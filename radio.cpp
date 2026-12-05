#include "radio.h"

#include <stdio.h>
#include <string.h>
#include <atomic>
#include "esp_log.h"
#include "esp_err.h"
#include "driver/adc.h"
#include "mirf.h"

#include "config.h"
#include "web.h"      // web_set_rpm / web_set_throttle

static const char *TAG = "RADIO_TX";

// ============================================================
// RADIO PACKETS - layout lives in protocol.h (shared with the receiver)
// ============================================================
static NRF24_t radio;
static uint8_t CAR_ADDRESS[6] = "RCENG";

typedef telemetry_packet_t TelemetryPacket;
static_assert(sizeof(realtime_packet_t) == 32, "RealtimePacket must be 32 bytes");
static_assert(sizeof(save_packet_t) == 32, "SavePacket must be 32 bytes");
static_assert(sizeof(TelemetryPacket) == 32, "TelemetryPacket must be 32 bytes");

static realtime_packet_t rtPacket = {};
static save_packet_t savePacket = {};
static TelemetryPacket telemetry = {};

// shared with the web task
static std::atomic<uint16_t> a_thr{0};
static std::atomic<bool> a_link{false};
static std::atomic<int> a_save{SAVE_IDLE};
static std::atomic<uint32_t> a_tel[8];

// save handshake (radio task only)
static uint8_t s_acked, s_tries, s_seq;

uint16_t radio_throttle_raw(void) { return a_thr.load(); }
float radio_throttle(void) { return a_thr.load() / 4095.0f; }
bool radio_linked(void) { return a_link.load(); }
save_state_t radio_save_state(void) { return (save_state_t)a_save.load(); }

void radio_telemetry(telemetry_packet_t *out)
{
    uint32_t w[8];
    for (int i = 0; i < 8; i++) w[i] = a_tel[i].load();
    memcpy(out, w, sizeof w);
}

uint8_t crc8(const uint8_t *d, size_t n)
{
    uint8_t c = 0;
    while (n--) { c ^= *d++; for (int i = 0; i < 8; i++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 7) : (uint8_t)(c << 1); }
    return c;
}

void radio_pack_realtime(realtime_packet_t *p, const settings_t *s, uint16_t thr, uint8_t seq)
{
    memset(p, 0, sizeof *p);
    p->type = PKT_REALTIME; p->seq = seq; p->throttle = thr;
    p->rt_bits = (s->nightMode ? RT_NIGHT : 0) | (s->handbrake ? RT_HANDBRAKE : 0) |
                 (s->batterySaver ? RT_BATSAVER : 0) | (s->autoLights ? RT_AUTOLIGHTS : 0) |
                 (s->autoHazard ? RT_AUTOHAZARD : 0) | (s->lowBatteryAlert ? RT_LOWBATALERT : 0);
    p->drift_sensor = s->sensorSensitivity; p->drift_joystick = s->joystickSensitivity;
    p->servo_speed = s->servoSpeed; p->servo_offset = s->servoOffset;
    p->led_front = s->ledFront; p->led_rear = s->ledRear; p->led_brake = s->ledBrake; p->led_brightness = s->ledBrightness;
    p->engine_volume = s->engineVolume; p->susp_front = s->frontSuspension; p->susp_rear = s->rearSuspension; p->signal = s->signal;
    p->crc8 = crc8((const uint8_t *)p, 31);
}

void radio_pack_save(save_packet_t *p, const settings_t *s, uint8_t save_seq)
{
    memset(p, 0, sizeof *p);
    p->type = PKT_SAVE; p->save_seq = save_seq;
    p->save_bits = (s->driftAssist ? SV_DRIFT : 0) | (s->engineSound ? SV_ENGINE_DEMO : 0) |
                   (s->flutter ? SV_FLUTTER : 0) | (s->pneumatic ? SV_PNEUMATIC : 0) | (s->turbo ? SV_TURBO : 0);
    p->horn_id = s->horn; p->car_sound_id = s->carSound; p->battery_type = s->batteryType;
    p->crc8 = crc8((const uint8_t *)p, 31);
}

// ============================================================
// ADC - CLASSIC ESP32 (ADC1_CHANNEL_0 = GPIO36)
// ============================================================
static void adcInit()
{
    ESP_ERROR_CHECK(adc1_config_width(ADC_WIDTH_BIT_12));
    ESP_ERROR_CHECK(adc1_config_channel_atten(THROTTLE_ADC_CHANNEL, ADC_ATTEN_DB_12));
    ESP_LOGI(TAG, "Throttle ADC initialized on GPIO36");
}

static uint16_t readThrottle()
{
    int raw = adc1_get_raw(THROTTLE_ADC_CHANNEL);
    if (raw < 0) raw = 0;
    if (raw > 4095) raw = 4095;
    return static_cast<uint16_t>(raw);
}

// ============================================================
// RADIO DEBUG HELPERS
// ============================================================
static void printAddress(uint8_t reg, const char *name)
{
    uint8_t addr[5] = {};
    Nrf24_readRegister(&radio, reg, addr, 5);
    ESP_LOGI(TAG, "%s = %02X %02X %02X %02X %02X", name,
             addr[0], addr[1], addr[2], addr[3], addr[4]);
}

static void printRadioDebug()
{
    uint8_t value = 0;
    Nrf24_readRegister(&radio, SETUP_RETR, &value, 1);
    ESP_LOGI(TAG, "SETUP_RETR = 0x%02X", value);
    Nrf24_readRegister(&radio, RF_CH, &value, 1);
    ESP_LOGI(TAG, "RF_CH = 0x%02X", value);
    Nrf24_readRegister(&radio, RF_SETUP, &value, 1);
    ESP_LOGI(TAG, "RF_SETUP = 0x%02X", value);
    Nrf24_readRegister(&radio, EN_AA, &value, 1);
    ESP_LOGI(TAG, "EN_AA = 0x%02X", value);
    Nrf24_readRegister(&radio, FEATURE, &value, 1);
    ESP_LOGI(TAG, "FEATURE = 0x%02X", value);
    Nrf24_readRegister(&radio, DYNPD, &value, 1);
    ESP_LOGI(TAG, "DYNPD = 0x%02X", value);
    Nrf24_readRegister(&radio, STATUS, &value, 1);
    ESP_LOGI(TAG, "STATUS = 0x%02X", value);
    printAddress(RX_ADDR_P0, "RX_ADDR_P0");
    printAddress(RX_ADDR_P1, "RX_ADDR_P1");
    printAddress(TX_ADDR, "TX_ADDR");
}

// ============================================================
// PUBLIC API
// ============================================================
void radio_init()
{
    adcInit();

    ESP_LOGI(TAG, "Initializing nRF24 transmitter");
    Nrf24_init(&radio);
    Nrf24_config(&radio, RADIO_CHANNEL, 32);          // both packet types are 32 bytes
    Nrf24_setTADDR(&radio, CAR_ADDRESS);
    Nrf24_configRegister(&radio, EN_AA, 0x3F);
    Nrf24_configRegister(&radio, SETUP_RETR, 0x4F);
    Nrf24_configRegister(&radio, DYNPD, 0x03);
    Nrf24_configRegister(&radio, FEATURE, 0x06);
    Nrf24_configRegister(&radio, STATUS, 0x70);

    s_seq = 0;
    s_acked = settings_save_seq();                    // the receiver is assumed to be in sync at boot
    s_tries = 0;

    printRadioDebug();
    ESP_LOGI(TAG, "Radio initialization complete");
}

void radio_step()
{
    static uint8_t cycle = 0;
    settings_t st;
    settings_get_all(&st);
    uint8_t saveSeq = settings_save_seq();
    uint16_t throttle = readThrottle();
    a_thr = throttle;
    web_set_throttle(throttle);

    // packet 1 = REALTIME (every cycle).  packet 2 = SAVE: takes every 2nd cycle while a saved setting is not acknowledged yet
    bool pending = saveSeq != s_acked;
    if (pending && s_tries == 0) a_save = SAVE_PENDING;
    bool sendSave = pending && (cycle++ & 1);

    if (sendSave) {
        radio_pack_save(&savePacket, &st, saveSeq);
        Nrf24_send(&radio, reinterpret_cast<uint8_t *>(&savePacket));
    } else {
        radio_pack_realtime(&rtPacket, &st, throttle, s_seq++);
        Nrf24_send(&radio, reinterpret_cast<uint8_t *>(&rtPacket));
    }

    if (Nrf24_isSend(&radio)) {
        a_link = true;
        if (Nrf24_dataReady(&radio)) {                // telemetry rides back inside the ACK
            Nrf24_getData(&radio, reinterpret_cast<uint8_t *>(&telemetry));
            uint32_t w[8];
            memcpy(w, &telemetry, sizeof w);
            for (int i = 0; i < 8; i++) a_tel[i] = w[i];
            web_set_rpm(telemetry.rpm);

            // first telemetry after boot: take over what the receiver has stored
            settings_sync_from_car(telemetry.saved_bits, telemetry.saved_horn,
                                   telemetry.saved_car_sound, telemetry.saved_battery);

            if (pending && telemetry.save_ack_seq == saveSeq) { s_acked = saveSeq; s_tries = 0; a_save = SAVE_DONE; }
        } else {
            ESP_LOGI(TAG, "ACK received | NO TELEMETRY");
        }
        if (sendSave) s_tries++;
    } else {
        a_link = false;
        ESP_LOGW(TAG, "MAX_RT");
    }

    if (saveSeq != s_acked && s_tries >= SAVE_MAX_TRIES) { s_acked = saveSeq; s_tries = 0; a_save = SAVE_FAILED; }
}
