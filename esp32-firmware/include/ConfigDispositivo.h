#pragma once
#include <Arduino.h>

// Configuración de red del nodo que se puede cambiar sin recompilar: se
// guarda en la NVS (memoria no volátil del ESP32) desde el portal web. La
// primera vez, o tras borrarla, se usan los valores de config.h.
struct ConfigDispositivo {
  String ssid;
  String password;
  String backendUrl;  // URL completa de /ingest (http:// o https://)
  String token;       // X-Device-Token del dispositivo
  // Destino espejo (opcional): recibe las mismas lecturas, pero no entrega
  // órdenes de relés. Vacío = desactivado. Ej.: el backend de producción
  // como principal y el local como espejo, o al revés.
  String backendUrl2;
  String token2;
};

// Lee la NVS; lo que no esté guardado toma el valor de config.h.
void cargarConfigDispositivo();

const ConfigDispositivo &configDispositivo();

// true si la configuración actual viene de la NVS (cambiada en el portal).
bool configDesdeMemoria();

bool guardarConfigDispositivo(const ConfigDispositivo &nueva);

// Guarda SOLO el token en la NVS (vinculacion por USB). No toca la red ni la URL
// y no actualiza la configuracion en RAM: el equipo se reinicia para cargarlo.
bool guardarTokenDispositivo(const String &token);

// Borra lo guardado: al reiniciar se vuelve a los valores de config.h.
void borrarConfigDispositivo();
