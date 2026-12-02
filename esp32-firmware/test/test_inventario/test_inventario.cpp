// Pruebas de ReglasInventario.h: `pio test -e native` (sin placa).
#include <unity.h>
#include "../../include/ReglasInventario.h"

void setUp(void) {}
void tearDown(void) {}

static void ciclos(DecisorInventario &d, uint8_t leidos, int n) {
  for (int i = 0; i < n; i++) d.registrarCiclo(leidos);
}

void test_no_envia_antes_de_3_ciclos(void) {
  DecisorInventario d;
  ciclos(d, 0x03, 2);
  TEST_ASSERT_EQUAL_UINT8(0, d.pendientes());
  TEST_ASSERT_FALSE(d.debeEnviar(1000));
}

void test_envia_a_los_3_ciclos_con_su_mascara(void) {
  DecisorInventario d;
  ciclos(d, 0x03, 3);
  TEST_ASSERT_EQUAL_UINT8(0x03, d.pendientes());
  TEST_ASSERT_TRUE(d.debeEnviar(1000));
}

void test_un_ciclo_fallido_reinicia_la_racha(void) {
  DecisorInventario d;
  ciclos(d, 0x10, 2);
  d.registrarCiclo(0x00);
  d.registrarCiclo(0x10);
  d.registrarCiclo(0x10);
  TEST_ASSERT_EQUAL_UINT8(0, d.pendientes());
  d.registrarCiclo(0x10);
  TEST_ASSERT_EQUAL_UINT8(0x10, d.pendientes());
}

void test_lo_tratado_no_se_reenvia(void) {
  DecisorInventario d;
  ciclos(d, 0x33, 3);
  d.registrarEnvio(0x33, 200, 5000);
  TEST_ASSERT_EQUAL_UINT8(0, d.pendientes());
  TEST_ASSERT_FALSE(d.debeEnviar(999999));
  ciclos(d, 0x33, 5);
  TEST_ASSERT_FALSE(d.debeEnviar(999999));
}

void test_respuesta_parcial_deja_el_resto_pendiente(void) {
  DecisorInventario d;
  ciclos(d, 0x33, 3);
  d.registrarEnvio(0x01, 200, 0);
  TEST_ASSERT_EQUAL_UINT8(0x32, d.pendientes());
}

void test_espera_30s_tras_fallo_de_red(void) {
  DecisorInventario d;
  ciclos(d, 0x01, 3);
  d.registrarEnvio(0, -1, 10000);
  TEST_ASSERT_FALSE(d.debeEnviar(39999));
  TEST_ASSERT_TRUE(d.debeEnviar(40000));
}

void test_espera_10_min_tras_4xx(void) {
  DecisorInventario d;
  ciclos(d, 0x01, 3);
  d.registrarEnvio(0, 403, 0);
  TEST_ASSERT_FALSE(d.debeEnviar(599999));
  TEST_ASSERT_TRUE(d.debeEnviar(600000));
}

void test_desborde_de_millis(void) {
  DecisorInventario d;
  ciclos(d, 0x01, 3);
  d.registrarEnvio(0, 500, 0xFFFFFF00u);  // vence ya pasado el desborde
  TEST_ASSERT_FALSE(d.debeEnviar(0xFFFFFF10u));
  TEST_ASSERT_FALSE(d.debeEnviar(0x00000000u));
  TEST_ASSERT_TRUE(d.debeEnviar(0xFFFFFF00u + 30000u));
}

int main(int, char **) {
  UNITY_BEGIN();
  RUN_TEST(test_no_envia_antes_de_3_ciclos);
  RUN_TEST(test_envia_a_los_3_ciclos_con_su_mascara);
  RUN_TEST(test_un_ciclo_fallido_reinicia_la_racha);
  RUN_TEST(test_lo_tratado_no_se_reenvia);
  RUN_TEST(test_respuesta_parcial_deja_el_resto_pendiente);
  RUN_TEST(test_espera_30s_tras_fallo_de_red);
  RUN_TEST(test_espera_10_min_tras_4xx);
  RUN_TEST(test_desborde_de_millis);
  return UNITY_END();
}
