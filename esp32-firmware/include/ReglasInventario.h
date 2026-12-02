#pragma once
// ReglasInventario.h — Cuándo y qué enviar al inventario de sensores.
// Lógica pura (sin Arduino): se prueba en el computador con `pio test -e native`.
//
// Cada «slot» es un sensor que el firmware puede declarar (bit i de las máscaras):
//   0 temperatura DHT22   1 humedad DHT22   2 temperatura DHT22-2
//   3 humedad DHT22-2     4 nivel de agua   5 calidad de aire
#include <stdint.h>

#define INVENTARIO_SLOTS 6

class DecisorInventario {
 public:
  enum {
    CICLOS_ESTABLES = 3,           // ciclos seguidos leyendo bien antes de declararlo
    ESPERA_REINTENTO_MS = 30000,   // entre intentos (fallo de red o envío parcial)
    ESPERA_TRAS_4XX_MS = 600000    // 10 min si el backend responde 4xx
  };

  // `leidos`: bits de los sensores que este ciclo leyeron un valor válido.
  void registrarCiclo(uint8_t leidos) {
    for (uint8_t i = 0; i < INVENTARIO_SLOTS; i++) {
      if (leidos & (1u << i)) {
        if (racha_[i] < 255) racha_[i]++;
      } else {
        racha_[i] = 0;
      }
    }
  }

  // Sensores estables (3 ciclos seguidos) que el backend aún no ha tratado.
  uint8_t pendientes() const {
    uint8_t m = 0;
    for (uint8_t i = 0; i < INVENTARIO_SLOTS; i++) {
      if (racha_[i] >= CICLOS_ESTABLES) m |= static_cast<uint8_t>(1u << i);
    }
    return static_cast<uint8_t>(m & ~tratados_);
  }

  // Resta con signo: sigue bien cuando millis() da la vuelta (~49 días).
  bool debeEnviar(uint32_t ahoraMs) const {
    if (pendientes() == 0) return false;
    if (!hayEspera_) return true;
    return static_cast<int32_t>(ahoraMs - hasta_) >= 0;
  }

  // `tratados`: bits que el backend contestó (creado, existente o rechazado).
  // Solo cuentan con un 2xx. Un 4xx espera 10 min; lo demás, 30 s.
  void registrarEnvio(uint8_t tratados, int codigoHttp, uint32_t ahoraMs) {
    uint32_t espera = ESPERA_REINTENTO_MS;
    if (codigoHttp >= 200 && codigoHttp < 300) {
      tratados_ |= tratados;
    } else if (codigoHttp >= 400 && codigoHttp < 500) {
      espera = ESPERA_TRAS_4XX_MS;
    }
    hasta_ = ahoraMs + espera;
    hayEspera_ = true;
  }

 private:
  uint8_t racha_[INVENTARIO_SLOTS] = {0, 0, 0, 0, 0, 0};
  uint8_t tratados_ = 0;
  uint32_t hasta_ = 0;
  bool hayEspera_ = false;
};
