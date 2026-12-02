import { BadRequestException } from '@nestjs/common';
import { esCanalRele, esUnidadEstado } from './reles';

// GPIO de datos disponibles para DHT22 en el firmware ESP32 DevKit.
// El firmware excluye además su PIN_RELE real.
export const GPIO_DHT22 = [
  4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33,
];

// Sensores que además de su código se identifican por conexión física
// (canal gpio:<n>). Cada modelo fija sus tipos, su unidad y los GPIO
// permitidos. El HC-SR04 se identifica por el pin ECHO (solo entrada); el TRIG
// queda fijo en el firmware.
export type ModeloConCanal = {
  modelo: string;
  tipos: string[];
  unidad: string | null;
  gpios: number[];
};

export const MODELOS_CON_CANAL: ModeloConCanal[] = [
  {
    modelo: 'DHT22',
    tipos: ['temperatura', 'humedad'],
    unidad: null,
    gpios: GPIO_DHT22,
  },
  {
    modelo: 'MQ-135',
    tipos: ['calidad de aire'],
    unidad: 'adc',
    // ADC1: es el único que funciona con el Wi-Fi encendido.
    gpios: [32, 33, 34, 35, 36, 39],
  },
  {
    modelo: 'HC-SR04',
    tipos: ['nivel_agua'],
    unidad: 'cm',
    gpios: [34, 35, 36, 39],
  },
];

// Forma en que una lectura por canal nombra el tipo: minúsculas, sin tildes y
// con "_" en vez de espacios ("calidad de aire" llega como calidad_de_aire).
export function claveTipoConexion(tipo: string) {
  return tipo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function validarConexionSensor(
  canal: string | null | undefined,
  tipo: string,
  modelo: string | null | undefined,
  unidad?: string | null,
) {
  if (canal == null) return;
  // Relés K1-K4: el canal es la identidad física; el tipo es solo su nombre
  // visible. Reportan 1/0, así que su unidad es "estado".
  if (canal.startsWith('rele:')) {
    if (!esCanalRele(canal) || !esUnidadEstado(unidad)) {
      throw new BadRequestException(
        'Un relé usa el canal rele:k1 a rele:k4 y la unidad "estado"',
      );
    }
    return;
  }
  const pin = /^gpio:(\d+)$/.exec(canal);
  const clave = claveTipoConexion(tipo);
  const definicion = MODELOS_CON_CANAL.find(
    (m) =>
      m.modelo === modelo?.trim().toUpperCase() &&
      m.tipos.some((t) => claveTipoConexion(t) === clave),
  );
  if (
    !pin ||
    canal !== `gpio:${Number(pin[1])}` ||
    !definicion ||
    !definicion.gpios.includes(Number(pin[1]))
  ) {
    throw new BadRequestException(
      'La conexión por canal requiere un modelo conocido con su tipo (DHT22: temperatura o humedad; MQ-135: calidad de aire; HC-SR04: nivel_agua) y un GPIO habilitado para ese modelo',
    );
  }
}

export function esConflictoConexion(error: unknown): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== 'P2002'
  )
    return false;
  // Según el adaptador, Prisma informa las columnas (meta.target) o el
  // nombre del índice (p. ej. el parcial "sensores_rele_canal_unico", creado
  // por SQL). Los dos índices de conexión mencionan "canal"; el del código
  // ("sensores_codigo_key") no.
  const meta = 'meta' in error ? error.meta : undefined;
  return JSON.stringify(meta ?? {}).includes('canal');
}
