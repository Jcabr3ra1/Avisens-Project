// registrar-inventario.ts — Alta idempotente de los sensores que el ESP32
// declara en su inventario (POST /ingest/inventario).
//
// Recibe un dispositivo ya autenticado por su token: el galpón y el
// dispositivo salen de ahí, nunca del cuerpo. Solo CREA lo que falta.
//
// Reglas:
// - Nunca modifica, reactiva ni borra un sensor: lo que ya existe (en cualquier
//   estado) se informa como «existente» y no se toca. Lo retirado no resucita.
// - Identidad: el DHT22 por (tipo, canal), porque un mismo GPIO da temperatura
//   y humedad; el MQ-135 y el HC-SR04 por modelo (un registro antiguo sin
//   canal, como los del seed, también cuenta y evita un segundo sensor).
// - Cada ítem se valida contra MODELOS_CON_CANAL (modelo, tipo y GPIO). El tipo
//   y la unidad que se guardan salen de la tabla, no del cuerpo, y el código lo
//   genera el servidor.
// - Un GPIO ya ocupado por otro modelo se rechaza.
// - Topes: MAX_ITEMS_INVENTARIO por envío y MAX_SENSORES_POR_DISPOSITIVO.
// - Los relés K1-K4 no entran aquí: siguen por POST /v1/sensores/reles.
// - El índice único (dispositivo_id, tipo, canal) de la base es lo que de
//   verdad impide duplicados si dos envíos llegan a la vez.
import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import {
  MODELOS_CON_CANAL,
  claveTipoConexion,
  type ModeloConCanal,
} from './conexion-sensor';

export const MAX_ITEMS_INVENTARIO = 16;
export const MAX_SENSORES_POR_DISPOSITIVO = 24;

const INTENTOS_CODIGO = 5;
const UNIDAD_DHT22: Record<string, string> = { temperatura: '°C', humedad: '%' };
// Modelos que se identifican por (tipo, canal); el resto, por modelo.
const IDENTIDAD_POR_TIPO_Y_CANAL = new Set(['DHT22']);

export type ItemInventario = { tipo: string; canal: string; modelo: string };

export type ResultadoItemInventario = ItemInventario & {
  resultado: 'creado' | 'existente' | 'rechazado';
  sensor_id: number | null;
  codigo: string | null;
  motivo: string | null;
};

export type ResultadoInventario = {
  creados: number;
  existentes: number;
  rechazados: number;
  items: ResultadoItemInventario[];
};

export type DispositivoParaInventario = { id: number; galpon_id: number };

type PrismaInventario = Pick<PrismaClient, 'sensor'>;

type SensorDelDispositivo = {
  id: number;
  codigo: string;
  tipo: string;
  canal: string | null;
  modelo: string | null;
  estado: string;
};

function esConflictoUnico(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

function modeloDe(sensor: { modelo: string | null }): string {
  return (sensor.modelo ?? '').trim().toUpperCase();
}

function resolverDefinicion(
  modelo: string,
  clave: string,
): { def: ModeloConCanal; tipo: string } | null {
  const def = MODELOS_CON_CANAL.find(
    (m) =>
      m.modelo === modelo && m.tipos.some((t) => claveTipoConexion(t) === clave),
  );
  const tipo = def?.tipos.find((t) => claveTipoConexion(t) === clave);
  return def && tipo ? { def, tipo } : null;
}

// Código interno legible, único en toda la base: PREFIJO-G<galpón>-<12 hex>.
function codigoServidor(tipo: string, galponId: number): string {
  const prefijo =
    claveTipoConexion(tipo)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 12) || 'SENSOR';
  const sufijo = randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase();
  return `${prefijo}-G${galponId}-${sufijo}`;
}

type ResultadoCreacion =
  | { estado: 'creado' | 'existente'; id: number; codigo: string }
  | { estado: 'sin_codigo' };

async function crearSensor(
  prisma: PrismaInventario,
  dispositivo: DispositivoParaInventario,
  def: ModeloConCanal,
  tipo: string,
  canal: string,
): Promise<ResultadoCreacion> {
  const unidad = def.unidad ?? UNIDAD_DHT22[claveTipoConexion(tipo)] ?? 'N/D';
  for (let intento = 0; intento < INTENTOS_CODIGO; intento += 1) {
    try {
      const creado = await prisma.sensor.create({
        data: {
          galpon_id: dispositivo.galpon_id,
          dispositivo_id: dispositivo.id,
          codigo: codigoServidor(tipo, dispositivo.galpon_id),
          tipo,
          canal,
          unidad_medida: unidad,
          modelo: def.modelo,
        },
        select: { id: true, codigo: true },
      });
      return { estado: 'creado', id: creado.id, codigo: creado.codigo };
    } catch (error: unknown) {
      if (!esConflictoUnico(error)) throw error;
      // ¿Otro envío simultáneo ocupó (dispositivo, tipo, canal)? Se mira la
      // base y no solo el error. Si sigue libre, el choque fue del código.
      const ocupante = await prisma.sensor.findFirst({
        where: {
          dispositivo_id: dispositivo.id,
          canal,
          tipo: { equals: tipo, mode: 'insensitive' },
        },
        select: { id: true, codigo: true },
      });
      if (ocupante) {
        return { estado: 'existente', id: ocupante.id, codigo: ocupante.codigo };
      }
    }
  }
  return { estado: 'sin_codigo' };
}

export async function registrarInventarioDispositivo(
  prisma: PrismaInventario,
  dispositivo: DispositivoParaInventario,
  items: ItemInventario[],
): Promise<ResultadoInventario> {
  // Una sola lectura: los sensores del dispositivo son pocos y se decide en
  // memoria. Lo que se cree en este envío se agrega a la lista para que los
  // ítems siguientes lo vean.
  const sensores: SensorDelDispositivo[] = await prisma.sensor.findMany({
    where: {
      dispositivo_id: dispositivo.id,
      galpon_id: dispositivo.galpon_id,
    },
    select: {
      id: true,
      codigo: true,
      tipo: true,
      canal: true,
      modelo: true,
      estado: true,
    },
  });

  const vistos = new Set<string>();
  const resultados: ResultadoItemInventario[] = [];

  const rechazar = (item: ItemInventario, motivo: string) =>
    resultados.push({
      ...item,
      resultado: 'rechazado',
      sensor_id: null,
      codigo: null,
      motivo,
    });
  const existente = (item: ItemInventario, sensor: { id: number; codigo: string }) =>
    resultados.push({
      ...item,
      resultado: 'existente',
      sensor_id: sensor.id,
      codigo: sensor.codigo,
      motivo: null,
    });

  for (let indice = 0; indice < items.length; indice += 1) {
    const item = items[indice];
    if (indice >= MAX_ITEMS_INVENTARIO) {
      rechazar(item, `Máximo ${MAX_ITEMS_INVENTARIO} ítems por envío`);
      continue;
    }

    const clave = claveTipoConexion(item.tipo);
    const canal = item.canal.trim();
    if (clave === 'rele' || /^rele:/i.test(canal)) {
      rechazar(
        item,
        'Los relés no entran en el inventario: se registran por POST /v1/sensores/reles',
      );
      continue;
    }

    const resuelto = resolverDefinicion(item.modelo.trim().toUpperCase(), clave);
    if (!resuelto) {
      rechazar(
        item,
        'Modelo o tipo no admitido (DHT22: temperatura o humedad; MQ-135: calidad de aire; HC-SR04: nivel_agua)',
      );
      continue;
    }
    const { def, tipo } = resuelto;

    const pin = /^gpio:(\d+)$/.exec(canal);
    if (
      !pin ||
      canal !== `gpio:${Number(pin[1])}` ||
      !def.gpios.includes(Number(pin[1]))
    ) {
      rechazar(item, `El canal ${canal} no es un GPIO habilitado para ${def.modelo}`);
      continue;
    }

    const llave = `${def.modelo}|${claveTipoConexion(tipo)}|${canal}`;
    if (vistos.has(llave)) {
      rechazar(item, 'Ítem repetido en el envío');
      continue;
    }
    vistos.add(llave);

    const claveCanonica = claveTipoConexion(tipo);
    const igual = sensores.find((s) =>
      IDENTIDAD_POR_TIPO_Y_CANAL.has(def.modelo)
        ? s.canal === canal && claveTipoConexion(s.tipo) === claveCanonica
        : modeloDe(s) === def.modelo ||
          (s.modelo === null && claveTipoConexion(s.tipo) === claveCanonica),
    );
    if (igual) {
      existente(item, igual);
      continue;
    }

    const ocupante = sensores.find(
      (s) =>
        s.canal === canal && s.estado !== 'retirado' && modeloDe(s) !== def.modelo,
    );
    if (ocupante) {
      rechazar(
        item,
        `El canal ${canal} ya lo usa ${ocupante.codigo} (${ocupante.modelo ?? 'sin modelo'})`,
      );
      continue;
    }

    const vigentes = sensores.filter((s) => s.estado !== 'retirado').length;
    if (vigentes >= MAX_SENSORES_POR_DISPOSITIVO) {
      rechazar(
        item,
        `Tope de ${MAX_SENSORES_POR_DISPOSITIVO} sensores por dispositivo alcanzado`,
      );
      continue;
    }

    const creado = await crearSensor(prisma, dispositivo, def, tipo, canal);
    if (creado.estado === 'sin_codigo') {
      rechazar(item, 'No se pudo reservar un código interno único; intenta de nuevo');
      continue;
    }
    if (creado.estado === 'existente') {
      existente(item, creado);
      continue;
    }
    sensores.push({
      id: creado.id,
      codigo: creado.codigo,
      tipo,
      canal,
      modelo: def.modelo,
      estado: 'activo',
    });
    resultados.push({
      ...item,
      resultado: 'creado',
      sensor_id: creado.id,
      codigo: creado.codigo,
      motivo: null,
    });
  }

  const contar = (r: ResultadoItemInventario['resultado']) =>
    resultados.filter((x) => x.resultado === r).length;
  return {
    creados: contar('creado'),
    existentes: contar('existente'),
    rechazados: contar('rechazado'),
    items: resultados,
  };
}
