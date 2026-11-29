#pragma once

#include "config.h"

void iniciarIntegracionSensores();
bool procesarTokenIntegracion(const char *linea);
void publicarLecturasSensores(const LecturaDHT &primera, const LecturaDHT &segunda,
                             float distanciaCm, const LecturaMQ135 &gas);
