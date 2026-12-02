#include <Arduino.h>
#include <U8g2lib.h>
#include <Wire.h>

#include "SensorDHT.h"
#include "SensorMQ135.h"
#include "SensorUltrasonico.h"
#ifdef AVISENS_INTEGRACION_SENSORES
#include "IntegracionSensores.h"
#endif

namespace
{
enum class Prueba { Todos, Ambiente, AmbosDht, Dht1, Dht2, Gas, Agua };

struct LecturasPantalla
{
  LecturaDHT primerDht{};
  LecturaDHT segundoDht{};
  LecturaMQ135 gas{};
  float distanciaCm = -1.0f;
};

SensorDHT dht1(DHTPIN, "DHT22 #1");
SensorDHT dht2(DHT2_PIN, "DHT22 #2");
SensorMQ135 gas;
SensorUltrasonico agua;
U8G2_SH1106_128X64_NONAME_F_HW_I2C pantalla(U8G2_R0, U8X8_PIN_NONE, PANTALLA_SCL, PANTALLA_SDA);
bool pantallaLista = false;
Prueba prueba = Prueba::Todos;
unsigned long ultimaLectura = 0;

void mostrarComandos()
{
  Serial.println("Comandos: TODOS, AMBIENTE (DHT22 y MQ-135), DHT, DHT1, DHT2, GAS, AGUA, PANTALLA, AYUDA");
}

void iniciarPantalla()
{
  pantallaLista = false;
  Serial.printf("Bus I2C en SDA GPIO %d y SCL GPIO %d\n", PANTALLA_SDA, PANTALLA_SCL);
  if (!Wire.begin(PANTALLA_SDA, PANTALLA_SCL, 100000))
  {
    Serial.println("No se pudo iniciar I2C");
    return;
  }

  uint8_t direccionPantalla = 0;
  for (uint8_t direccion = 0x08; direccion <= 0x77; ++direccion)
  {
    Wire.beginTransmission(direccion);
    if (Wire.endTransmission() == 0)
    {
      Serial.printf("Dispositivo I2C detectado en 0x%02X\n", direccion);
      if (direccionPantalla == 0 && (direccion == 0x3C || direccion == 0x3D))
        direccionPantalla = direccion;
    }
  }
  Wire.end();
  if (direccionPantalla == 0)
  {
    Serial.println("SH1106 sin respuesta en 0x3C o 0x3D");
    return;
  }

  pantalla.setI2CAddress(direccionPantalla << 1);
  pantalla.begin();
  pantalla.setFont(u8g2_font_6x10_tf);
  pantallaLista = true;
  Serial.printf("Pantalla SH1106 lista en 0x%02X\n", direccionPantalla);
}

void procesarComando(String comando)
{
  comando.trim();
  comando.toUpperCase();

  if (comando == "TODOS")
  {
    prueba = Prueba::Todos;
  }
  else if (comando == "AMBIENTE")
  {
    prueba = Prueba::Ambiente;
  }
  else if (comando == "DHT")
  {
    prueba = Prueba::AmbosDht;
  }
  else if (comando == "DHT1")
  {
    prueba = Prueba::Dht1;
  }
  else if (comando == "DHT2")
  {
    prueba = Prueba::Dht2;
  }
  else if (comando == "GAS")
  {
    prueba = Prueba::Gas;
    Serial.printf("Probando MQ-135 en GPIO %d\n", MQ135_PIN);
  }
  else if (comando == "AGUA")
  {
    prueba = Prueba::Agua;
    Serial.printf("Probando HC-SR04: TRIG GPIO %d, ECHO GPIO %d\n", TRIG_AGUA, ECHO_AGUA);
  }
  else if (comando == "PANTALLA")
  {
    iniciarPantalla();
    return;
  }
  else
  {
    if (comando.length() != 0)
      mostrarComandos();
    return;
  }

  ultimaLectura = millis();
}

void leerComandos()
{
#ifdef AVISENS_INTEGRACION_SENSORES
  static char linea[160]; // Prefijo USB + token de hasta 127 caracteres.
#else
  static char linea[17];
#endif
  static size_t longitud = 0;

  while (Serial.available())
  {
    const char caracter = static_cast<char>(Serial.read());
    if (caracter == '\n' || caracter == '\r')
    {
      if (longitud > 0 && longitud < sizeof(linea))
      {
        linea[longitud] = '\0';
#ifdef AVISENS_INTEGRACION_SENSORES
        if (procesarTokenIntegracion(linea))
        {
          longitud = 0;
          continue;
        }
#endif
        procesarComando(linea);
      }
      longitud = 0;
    }
    else if (longitud < sizeof(linea))
    {
      linea[longitud++] = caracter;
    }
  }
}

LecturaDHT imprimirDht(SensorDHT &sensor, const char *nombre)
{
  const LecturaDHT lectura = sensor.leer();
  if (lectura.valida)
    Serial.printf("%s  %.1f C  %.1f %% HR\n", nombre, lectura.temperatura, lectura.humedad);
  return lectura;
}

LecturaMQ135 imprimirGas()
{
#if defined(AVISENS_INTEGRACION_SENSORES) && MQ135_PIN < 32
  return {}; // GPIO de ADC2 ocupado mientras se usa Wi-Fi.
#else
  const LecturaMQ135 lectura = gas.leer();
  if (lectura.valida)
    Serial.printf("MQ-135 (GPIO %d)  ADC filtrado: %d\n", MQ135_PIN, lectura.rawValue);
  else
    Serial.printf("MQ-135 (GPIO %d)  sin lectura ADC valida\n", MQ135_PIN);
  return lectura;
#endif
}

float imprimirAgua()
{
  const unsigned long timestampAnterior = agua.getUltimaLectura().timestamp;
  const LecturaUltrasonico lectura = agua.leer();
  if (lectura.estado == EstadoSensorUltrasonico::OK && lectura.timestamp != timestampAnterior)
  {
    Serial.printf("HC-SR04  %.1f cm\n", lectura.distancia);
    return lectura.distancia;
  }
  Serial.println("HC-SR04  sin una medicion nueva");
  return -1.0f;
}

void dibujarDht(uint8_t fila, const char *nombre, const LecturaDHT &lectura)
{
  char linea[24];
  if (lectura.valida)
    snprintf(linea, sizeof(linea), "%s %.1fC %.1f%%", nombre, lectura.temperatura, lectura.humedad);
  else
    snprintf(linea, sizeof(linea), "%s --", nombre);
  pantalla.drawStr(0, fila, linea);
}

void actualizarPantalla(const LecturasPantalla &lecturas)
{
  if (!pantallaLista)
    return;

  pantalla.clearBuffer();
  pantalla.drawStr(0, 9, "Sensores Avisens");
  pantalla.drawHLine(0, 12, pantalla.getDisplayWidth());
  dibujarDht(24, "DHT1", lecturas.primerDht);
  dibujarDht(36, "DHT2", lecturas.segundoDht);

  char linea[24];
  if (lecturas.gas.valida)
  {
    snprintf(linea, sizeof(linea), "MQ-135 ADC %d", lecturas.gas.rawValue);
    pantalla.drawStr(0, 48, linea);
  }
  else
    pantalla.drawStr(0, 48, "MQ-135 ADC --");

  if (lecturas.distanciaCm >= 0.0f)
  {
    snprintf(linea, sizeof(linea), "HC-SR04 %.1f cm", lecturas.distanciaCm);
    pantalla.drawStr(0, 60, linea);
  }
  else
    pantalla.drawStr(0, 60, "HC-SR04 -- cm");

  pantalla.sendBuffer();
}
} // namespace

void setup()
{
  Serial.begin(BAUD_RATE);
  Serial.println("\nAvisens - Diagnostico de sensores");
  mostrarComandos();
  dht1.begin();
  dht2.begin();
  gas.begin();
  agua.begin();
  iniciarPantalla();
#ifdef AVISENS_INTEGRACION_SENSORES
  iniciarIntegracionSensores();
#endif
  ultimaLectura = millis();
}

void loop()
{
  leerComandos();

  const unsigned long ahora = millis();
  if (ahora - ultimaLectura < INTERVALO_SENSORES)
  {
    delay(10);
    return;
  }
  ultimaLectura = ahora;

  LecturasPantalla lecturas;
  switch (prueba)
  {
    case Prueba::Todos:
    case Prueba::Ambiente:
    case Prueba::AmbosDht:
      lecturas.primerDht = imprimirDht(dht1, "DHT22 #1");
      lecturas.segundoDht = imprimirDht(dht2, "DHT22 #2");
      if (prueba != Prueba::AmbosDht)
        lecturas.gas = imprimirGas();
      if (prueba == Prueba::Todos)
        lecturas.distanciaCm = imprimirAgua();
      break;
    case Prueba::Dht1:
      lecturas.primerDht = imprimirDht(dht1, "DHT22 #1");
      break;
    case Prueba::Dht2:
      lecturas.segundoDht = imprimirDht(dht2, "DHT22 #2");
      break;
    case Prueba::Gas:
      lecturas.gas = imprimirGas();
      break;
    case Prueba::Agua:
      lecturas.distanciaCm = imprimirAgua();
      break;
  }
  actualizarPantalla(lecturas);
#ifdef AVISENS_INTEGRACION_SENSORES
  publicarLecturasSensores(lecturas.primerDht, lecturas.segundoDht, lecturas.distanciaCm, lecturas.gas);
#endif
}
