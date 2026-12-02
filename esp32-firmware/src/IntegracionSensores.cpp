#include "IntegracionSensores.h"

#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <cstring>
#include <ctime>

#include "isrg_root_x1.h"

namespace
{
constexpr char URL_INGESTA[] = "https://avisens-project-production.up.railway.app/ingest";
constexpr char ESPACIO_NVS[] = "avisens-int";
constexpr char PREFIJO_TOKEN[] = "AVISENS_TOKEN:";
constexpr char PREFIJO_TOKEN_LOCAL[] = "AVISENS_TOKEN_LOCAL:";
constexpr unsigned long INTERVALO_ENVIO = 15000;
constexpr time_t FECHA_MINIMA_SNTP = 1700000000;

bool integracionConfigurada = false;
bool tokenGuardado = false;
String tokenDispositivo;
unsigned long ultimoIntento = 0;

void agregarLecturaPorCodigo(JsonArray lecturas, const char *codigo, float valor)
{
  if (codigo[0] == '\0')
    return;

  JsonObject lectura = lecturas.add<JsonObject>();
  lectura["codigo"] = codigo;
  lectura["valor"] = valor;
}

void agregarLecturasDht22(JsonArray lecturas, uint8_t gpio, const char *codigoHumedad, const LecturaDHT &lectura)
{
  if (!lectura.valida)
    return;

  agregarLecturaPorCodigo(lecturas, codigoHumedad, lectura.humedad);

  JsonObject temperatura = lecturas.add<JsonObject>();
  temperatura["tipo"] = "temperatura";
  temperatura["canal"] = String("gpio:") + static_cast<unsigned int>(gpio);
  temperatura["valor"] = lectura.temperatura;
}
} // namespace

void iniciarIntegracionSensores()
{
  Preferences preferencias;
  if (preferencias.begin(ESPACIO_NVS, true))
  {
    tokenDispositivo = preferencias.getString("token", "");
    preferencias.end();
  }
  tokenGuardado = !tokenDispositivo.isEmpty();
  if (!tokenGuardado)
    tokenDispositivo = INTEGRACION_TOKEN;

  if (WIFI_SSID[0] == '\0' ||
      INTEGRACION_CODIGO_HUM_1[0] == '\0' || INTEGRACION_CODIGO_HUM_2[0] == '\0')
  {
    Serial.println("[Avisens] Completa WIFI_SSID e INTEGRACION_CODIGO_HUM_1/2 en config.h");
    return;
  }
  if (std::strcmp(INTEGRACION_CODIGO_HUM_1, INTEGRACION_CODIGO_HUM_2) == 0)
  {
    Serial.println("[Avisens] Los DHT22 deben tener codigos de humedad distintos");
    return;
  }

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(0, 0, "time.cloudflare.com", "pool.ntp.org");
  integracionConfigurada = true;
  Serial.printf("[Avisens] Humedad GPIO %d -> %s | GPIO %d -> %s\n",
                DHTPIN, INTEGRACION_CODIGO_HUM_1, DHT2_PIN, INTEGRACION_CODIGO_HUM_2);
  if (tokenDispositivo.isEmpty())
    Serial.println("[Avisens] Pendiente: Vincular ESP32 por USB desde la web desplegada");
}

bool procesarTokenIntegracion(const char *linea)
{
  if (std::strncmp(linea, PREFIJO_TOKEN_LOCAL, sizeof(PREFIJO_TOKEN_LOCAL) - 1) == 0)
  {
    Serial.println("[Provision] ERROR: Vincula desde la web de Avisens desplegada");
    return true;
  }
  if (std::strncmp(linea, PREFIJO_TOKEN, sizeof(PREFIJO_TOKEN) - 1) != 0)
    return false;

  const char *token = linea + sizeof(PREFIJO_TOKEN) - 1;
  const size_t longitud = std::strlen(token);
  if (longitud < 16 || longitud >= 128 || std::strpbrk(token, " \t\r\n\v\f"))
  {
    Serial.println("[Provision] ERROR: Formato de token invalido");
    return true;
  }

  if (!tokenGuardado || tokenDispositivo != token)
  {
    Preferences preferencias;
    if (!preferencias.begin(ESPACIO_NVS, false) || preferencias.putString("token", token) != longitud)
    {
      Serial.println("[Provision] ERROR: No se pudo guardar el token en el ESP32");
      return true;
    }
    preferencias.end();
    tokenDispositivo = token;
    tokenGuardado = true;
    ultimoIntento = millis() - INTERVALO_ENVIO;
  }

  Serial.println("[Provision] TOKEN_OK");
  return true;
}

void publicarLecturasSensores(const LecturaDHT &primera, const LecturaDHT &segunda,
                             float distanciaCm, const LecturaMQ135 &gas)
{
  if (!integracionConfigurada || tokenDispositivo.isEmpty())
    return;

  const unsigned long ahora = millis();
  if (ahora - ultimoIntento < INTERVALO_ENVIO)
    return;
  ultimoIntento = ahora;

  if (WiFi.status() != WL_CONNECTED)
  {
    Serial.println("[Avisens] Esperando conexion Wi-Fi");
    return;
  }
  if (std::time(nullptr) < FECHA_MINIMA_SNTP)
  {
    Serial.println("[Avisens] Esperando sincronizar la hora para validar HTTPS");
    return;
  }

  JsonDocument solicitud;
  JsonArray lecturas = solicitud["lecturas"].to<JsonArray>();
  agregarLecturasDht22(lecturas, DHTPIN, INTEGRACION_CODIGO_HUM_1, primera);
  agregarLecturasDht22(lecturas, DHT2_PIN, INTEGRACION_CODIGO_HUM_2, segunda);
  if (distanciaCm >= 0.0f)
    agregarLecturaPorCodigo(lecturas, INTEGRACION_CODIGO_AGUA, distanciaCm);
  if (gas.valida)
    agregarLecturaPorCodigo(lecturas, INTEGRACION_CODIGO_GAS, gas.rawValue);
  if (lecturas.size() == 0)
    return;

  String cuerpo;
  serializeJson(solicitud, cuerpo);

  WiFiClientSecure tls;
  tls.setCACert(ISRG_ROOT_X1);
  tls.setHandshakeTimeout(5);
  HTTPClient http;
  if (!http.begin(tls, URL_INGESTA))
  {
    Serial.println("[Avisens] No se pudo iniciar HTTPS");
    return;
  }
  http.setConnectTimeout(3000);
  http.setTimeout(3000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", tokenDispositivo);
  const int estado = http.POST(cuerpo);

  if (estado != 201)
  {
    Serial.printf("[Avisens] Envio fallido, estado %d\n", estado);
    return;
  }

  JsonDocument respuesta;
  const DeserializationError error = deserializeJson(respuesta, http.getString());
  if (error || !respuesta["registradas"].is<int>())
  {
    Serial.println("[Avisens] HTTP 201 sin confirmacion del numero de lecturas");
    return;
  }

  Serial.printf("[Avisens] HTTP 201 | lecturas registradas: %d\n", respuesta["registradas"].as<int>());
  for (JsonVariantConst codigo : respuesta["ignoradas"].as<JsonArrayConst>())
    Serial.printf("[Avisens] Codigo ignorado: %s\n", codigo | "");
}
