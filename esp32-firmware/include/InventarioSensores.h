#pragma once
#include <Arduino.h>
#include "ServicioIngesta.h"

// Sensores que el firmware puede declarar al backend (POST /ingest/inventario).
// El orden coincide con los bits de ReglasInventario.h.
enum SlotInventario : uint8_t {
  SLOT_TEMP = 0,    // temperatura del DHT22 principal
  SLOT_HUM = 1,     // humedad del DHT22 principal
  SLOT_TEMP_2 = 2,  // temperatura del segundo DHT22 (si DHT2_PIN existe)
  SLOT_HUM_2 = 3,   // humedad del segundo DHT22
  SLOT_AGUA = 4,    // nivel de agua (HC-SR04, canal = pin ECHO)
  SLOT_GAS = 5      // calidad de aire (MQ-135)
};

// Código con el que se reporta ese sensor: el que devolvió el inventario del
// backend o, si no hay (aún o fue rechazado), `porDefecto` (el de config.h).
const char *codigoInventario(SlotInventario slot, const char *porDefecto);

// Se llama una vez por ciclo de envío, con Wi-Fi. Solo actúa si hay hora
// sincronizada y token: cuenta ciclos estables y, cuando toca, declara los
// sensores al backend. No bloquea más que un POST (timeout de ingesta).
void actualizarInventario(const CicloIngesta &ciclo);
