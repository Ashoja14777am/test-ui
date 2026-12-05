#pragma once
#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>
#include "protocol.h"
#include "settings.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef enum { SAVE_IDLE, SAVE_PENDING, SAVE_DONE, SAVE_FAILED } save_state_t;

uint8_t  crc8(const uint8_t *d, size_t n);
void     radio_pack_realtime(realtime_packet_t *p, const settings_t *s, uint16_t thr, uint8_t seq);
void     radio_pack_save(save_packet_t *p, const settings_t *s, uint8_t save_seq);

void     radio_init(void);                 /* ADC + nRF24 */
void     radio_step(void);                 /* one send / ACK cycle, call every RADIO_LOOP_MS */

uint16_t radio_throttle_raw(void);
float    radio_throttle(void);             /* 0..1 */
bool     radio_linked(void);
save_state_t radio_save_state(void);
void     radio_telemetry(telemetry_packet_t *out);   /* last telemetry from the car */

#ifdef __cplusplus
}
#endif
