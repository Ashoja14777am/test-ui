#pragma once
/* nRF24: three 32-byte payloads. Share this file with the receiver firmware.
 *   transmitter -> receiver : REALTIME packet (every cycle)  and  SAVE packet (only after a "saved" setting changed)
 *   receiver -> transmitter : TELEMETRY (comes back inside the ACK of every packet)
 * Byte 0 of a transmitter packet is its type; byte 31 is a crc8 (poly 0x07) over bytes 0..30. */
#include <stdint.h>

#define PKT_REALTIME 0x01
#define PKT_SAVE     0x02

/* rt_bits */
#define RT_NIGHT 0x01
#define RT_HANDBRAKE 0x02
#define RT_BATSAVER 0x04
#define RT_AUTOLIGHTS 0x08
#define RT_AUTOHAZARD 0x10
#define RT_LOWBATALERT 0x20
/* save_bits */
#define SV_DRIFT 0x01
#define SV_ENGINE_DEMO 0x02
#define SV_FLUTTER 0x04
#define SV_PNEUMATIC 0x08
#define SV_TURBO 0x10

/* REALTIME: never stored, applied on arrival */
typedef struct __attribute__((packed)) {
    uint8_t  type;                     /* 0   PKT_REALTIME */
    uint8_t  seq;                      /* 1   rolling counter */
    uint16_t throttle;                 /* 2-3 raw ADC 0..4095 */
    uint8_t  rt_bits;                  /* 4   the realtime byte (RT_*) */
    uint8_t  drift_sensor, drift_joystick, servo_speed, servo_offset;   /* 5-8   1..10, 1..10, 1..10, 0..100 (50 = centre) */
    uint8_t  led_front, led_rear, led_brake, led_brightness;            /* 9-12  0 auto,1 on,2 off ; 0..100 */
    uint8_t  engine_volume, susp_front, susp_rear, signal;              /* 13-16 0..100 ; 6..9 mm ; 0 off,1 left,2 right,3 hazard */
    uint8_t  reserved[14];             /* 17-30 */
    uint8_t  crc8;                     /* 31 */
} realtime_packet_t;

/* SAVE: the receiver writes it to NVS (only if something changed) and echoes save_seq in telemetry */
typedef struct __attribute__((packed)) {
    uint8_t  type;                     /* 0   PKT_SAVE */
    uint8_t  save_seq;                 /* 1   changes with every new save */
    uint8_t  save_bits;                /* 2   the saved byte (SV_*) */
    uint8_t  horn_id, car_sound_id, battery_type;   /* 3-5   0..7, 0..7, 0..9 */
    uint8_t  reserved[25];             /* 6-30 */
    uint8_t  crc8;                     /* 31 */
} save_packet_t;

/* telemetry flags (byte 3): 1 = fault */
#define TF_ESC 0x01
#define TF_IMU 0x02
#define TF_SERVO 0x04
#define TF_LED 0x08
#define TF_SOUND 0x10
#define TF_IMU_VALID 0x20

typedef struct __attribute__((packed)) {
    uint16_t rpm;                      /* 0-1 */
    uint8_t  save_ack_seq;             /* 2   save_seq the receiver has stored */
    uint8_t  flags;                    /* 3   TF_* */
    int16_t  yaw10, pitch10, roll10;   /* 4-9   IMU degrees x10 */
    int16_t  gx100, gy100;             /* 10-13 lateral / longitudinal g x100 */
    uint16_t rx_mv;                    /* 14-15 receiver battery mV */
    uint8_t  saved_bits;               /* 16   what the receiver has stored (the transmitter keeps nothing) */
    uint8_t  saved_horn;               /* 17 */
    uint8_t  saved_car_sound;          /* 18 */
    uint8_t  saved_battery;            /* 19 */
    int8_t   joy_x, joy_y;             /* 20-21 joystick as the receiver sees it, -100..100 */
    uint8_t  reserved[10];             /* 22-31 */
} telemetry_packet_t;

#ifdef __cplusplus
static_assert(sizeof(realtime_packet_t) == 32, "32 bytes");
static_assert(sizeof(save_packet_t) == 32, "32 bytes");
static_assert(sizeof(telemetry_packet_t) == 32, "32 bytes");
#else
_Static_assert(sizeof(realtime_packet_t) == 32, "32 bytes");
_Static_assert(sizeof(save_packet_t) == 32, "32 bytes");
_Static_assert(sizeof(telemetry_packet_t) == 32, "32 bytes");
#endif
