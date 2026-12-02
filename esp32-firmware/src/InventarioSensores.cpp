#include "InventarioSensores.h"
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include "config.h"
#include "ConfigDispositivo.h"
#include "ReglasInventario.h"

// Todo corre en tareaWiFi (armarLecturas también): no hay acceso concurrente.

namespace {

struct DefSlot {
  const char *tipo;    // como lo acepta el backend (claveTipoConexion)
  const char *modelo;  // MODELOS_CON_CANAL
};

const DefSlot DEFS[INVENTARIO_SLOTS] = {
    {"temperatura", "DHT22"},     {"humedad", "DHT22"},
    {"temperatura", "DHT22"},     {"humedad", "DHT22"},
    {"nivel_agua", "HC-SR04"},    {"calidad_de_aire", "MQ-135"},
};

const size_t LARGO_CODIGO = 48;
char codigos[INVENTARIO_SLOTS][LARGO_CODIGO] = {{0}};
DecisorInventario decisor;

int pinDeSlot(uint8_t slot) {
  switch (slot) {
    case SLOT_TEMP:
    case SLOT_HUM:
      return DHTPIN;
#ifdef DHT2_PIN
    case SLOT_TEMP_2:
    case SLOT_HUM_2:
      return DHT2_PIN;
#endif
    case SLOT_AGUA:
      return ECHO_AGUA;
    case SLOT_GAS:
      return MQ135_PIN;
    default:
      return -1;
  }
}

String canalDeSlot(uint8_t slot) { return "gpio:" + String(pinDeSlot(slot)); }

// Declara al backend los sensores `pendientes`. Registra el resultado en el
// decisor (qué se trató y cuándo reintentar).
void enviarInventario(const ConfigDispositivo &cfg, uint8_t pendientes, uint32_t ahora) {
  // backendUrl es la URL de /ingest; el inventario cuelga de ella.
  String url = cfg.backendUrl;
  while (url.endsWith("/")) url.remove(url.length() - 1);
  if (!url.endsWith("/ingest")) {
    Serial.println("[Inventario] La URL del backend no termina en /ingest: no se puede derivar /ingest/inventario");
    decisor.registrarEnvio(0, 400, ahora);
    return;
  }
  url += "/inventario";

  JsonDocument envio;
  JsonArray items = envio["items"].to<JsonArray>();
  for (uint8_t s = 0; s < INVENTARIO_SLOTS; s++) {
    if (!(pendientes & (1u << s))) continue;
    JsonObject o = items.add<JsonObject>();
    o["tipo"] = DEFS[s].tipo;
    o["canal"] = canalDeSlot(s);
    o["modelo"] = DEFS[s].modelo;
  }
  String cuerpo;
  serializeJson(envio, cuerpo);

  HTTPClient http;
  WiFiClient clientePlano;
  WiFiClientSecure clienteTls;
  if (url.startsWith("https://")) {
    clienteTls.setInsecure();  // mismo criterio que /ingest
    http.begin(clienteTls, url);
  } else {
    http.begin(clientePlano, url);
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", cfg.token);
  http.setTimeout(TIMEOUT_INGESTA_MS);
  const int codigoHttp = http.POST(cuerpo);
  const String respuesta = http.getString();
  http.end();

  if (codigoHttp < 200 || codigoHttp >= 300) {
    Serial.printf("[Inventario] Fallo (codigo %d): %s\n", codigoHttp,
                  respuesta.substring(0, 120).c_str());
    decisor.registrarEnvio(0, codigoHttp, ahora);
    return;
  }

  JsonDocument r;
  if (deserializeJson(r, respuesta) != DeserializationError::Ok || !r["items"].is<JsonArray>()) {
    Serial.println("[Inventario] 2xx pero la respuesta no trae la lista items");
    decisor.registrarEnvio(0, 400, ahora);
    return;
  }

  uint8_t tratados = 0;
  for (JsonObject it : r["items"].as<JsonArray>()) {
    const char *tipo = it["tipo"] | "";
    const char *canal = it["canal"] | "";
    const char *resultado = it["resultado"] | "";
    const char *codigo = it["codigo"] | "";
    const char *motivo = it["motivo"] | "";
    for (uint8_t s = 0; s < INVENTARIO_SLOTS; s++) {
      if (!(pendientes & (1u << s))) continue;
      if (strcmp(tipo, DEFS[s].tipo) != 0 || !canalDeSlot(s).equals(canal)) continue;
      if (strcmp(resultado, "rechazado") == 0) {
        // Ese sensor sigue con su código de config.h.
        Serial.printf("[Inventario] Rechazado %s %s: %s\n", tipo, canal, motivo);
        tratados |= static_cast<uint8_t>(1u << s);
      } else if (codigo[0] != '\0') {
        strlcpy(codigos[s], codigo, LARGO_CODIGO);
        Serial.printf("[Inventario] %s %s -> %s (%s)\n", tipo, canal, codigo, resultado);
        tratados |= static_cast<uint8_t>(1u << s);
      }
      break;
    }
  }
  // Un 2xx que no trató nada no se reintenta cada 30 s: espera larga.
  decisor.registrarEnvio(tratados, tratados != 0 ? codigoHttp : 400, ahora);
}

}  // namespace

const char *codigoInventario(SlotInventario slot, const char *porDefecto) {
  return codigos[slot][0] != '\0' ? codigos[slot] : porDefecto;
}

void actualizarInventario(const CicloIngesta &ciclo) {
  const ConfigDispositivo &cfg = configDispositivo();
  if (!horaSincronizada() || cfg.token.length() == 0 || cfg.backendUrl.length() == 0) return;

  uint8_t leidos = 0;
  if (ciclo.incluirDht) leidos |= (1u << SLOT_TEMP) | (1u << SLOT_HUM);
#ifdef DHT2_PIN
  if (ciclo.incluirDht2) leidos |= (1u << SLOT_TEMP_2) | (1u << SLOT_HUM_2);
#endif
  if (ciclo.incluirAgua) leidos |= (1u << SLOT_AGUA);
  if (ciclo.incluirGas) leidos |= (1u << SLOT_GAS);
  decisor.registrarCiclo(leidos);

  const uint32_t ahora = millis();
  if (!decisor.debeEnviar(ahora)) return;
  enviarInventario(cfg, decisor.pendientes(), ahora);
}
