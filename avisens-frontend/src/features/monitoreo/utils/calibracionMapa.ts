// Calibración del mapa térmico: convierte entre el espacio del mapa y la base de datos y
// calcula qué hay que guardar.
//
// Convención: el mapa 3D usa coordenadas CENTRADAS en el galpón (x entre -ancho/2 y ancho/2,
// z entre -largo/2 y largo/2). La base guarda la posición en metros DESDE LA ESQUINA del galpón
// (coordenada_x de 0 a ancho, coordenada_y de 0 a largo): el backend rechaza negativos (@Min(0)).

export type Dimensiones = { ancho: number; largo: number };
export type PuntoPosicion = { id: number; x: number; z: number; altura: number };
export type PosicionGuardada = { x: number | null; y: number | null; altura: number | null };
export type PayloadPosicionSensor = {
  coordenada_x: number;
  coordenada_y: number;
  altura_metros: number;
};
export type CambiosCalibracion = {
  galpon: { ancho_metros?: number; largo_metros?: number } | null;
  sensores: { id: number; payload: PayloadPosicionSensor }[];
};

const TOLERANCIA = 0.005;
const ALTURA_MAXIMA_M = 100;

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

function acotar(valor: number, maximo: number): number {
  return Math.min(Math.max(valor, 0), maximo);
}

function distinto(nuevo: number, guardado: number | null): boolean {
  return guardado === null || Math.abs(nuevo - guardado) > TOLERANCIA;
}

/** De la base (desde la esquina) al mapa (centrado). null si el sensor no tiene posición guardada. */
export function deBdAMapa(
  coordenada: number | null | undefined,
  dimension: number,
): number | null {
  if (coordenada === null || coordenada === undefined) return null;
  return coordenada - dimension / 2;
}

/** Del mapa (centrado) a lo que acepta el backend: metros desde la esquina, dentro del galpón. */
export function aCoordenadasDeBd(
  punto: PuntoPosicion,
  dimensiones: Dimensiones,
): PayloadPosicionSensor {
  return {
    coordenada_x: acotar(redondear(punto.x + dimensiones.ancho / 2), dimensiones.ancho),
    coordenada_y: acotar(redondear(punto.z + dimensiones.largo / 2), dimensiones.largo),
    altura_metros: acotar(redondear(punto.altura), ALTURA_MAXIMA_M),
  };
}

/**
 * Qué hay que enviar al backend: el tamaño del galpón si cambió y, de los sensores, los que
 * tienen una posición distinta de la guardada (o ninguna guardada todavía).
 */
export function calcularCambiosCalibracion(params: {
  dimensiones: Dimensiones;
  dimensionesGuardadas: { ancho: number | null; largo: number | null };
  puntos: PuntoPosicion[];
  guardados: ReadonlyMap<number, PosicionGuardada>;
}): CambiosCalibracion {
  const { dimensionesGuardadas, puntos, guardados } = params;
  const dimensiones: Dimensiones = {
    ancho: redondear(params.dimensiones.ancho),
    largo: redondear(params.dimensiones.largo),
  };

  const galpon: { ancho_metros?: number; largo_metros?: number } = {};
  if (distinto(dimensiones.ancho, dimensionesGuardadas.ancho)) galpon.ancho_metros = dimensiones.ancho;
  if (distinto(dimensiones.largo, dimensionesGuardadas.largo)) galpon.largo_metros = dimensiones.largo;

  const sensores: CambiosCalibracion["sensores"] = [];
  for (const punto of puntos) {
    const payload = aCoordenadasDeBd(punto, dimensiones);
    const actual = guardados.get(punto.id);
    const igual =
      actual !== undefined &&
      !distinto(payload.coordenada_x, actual.x) &&
      !distinto(payload.coordenada_y, actual.y) &&
      !distinto(payload.altura_metros, actual.altura);
    if (!igual) sensores.push({ id: punto.id, payload });
  }

  return { galpon: Object.keys(galpon).length > 0 ? galpon : null, sensores };
}

/** Mensaje que devolvió el backend (validación o permiso), o "" si no hay. */
export function mensajeDeRechazo(motivo: unknown): string {
  const dato = (motivo as { response?: { data?: { message?: unknown } } } | null)?.response?.data
    ?.message;
  if (Array.isArray(dato)) {
    return dato.filter((m): m is string => typeof m === "string").join("; ");
  }
  return typeof dato === "string" ? dato : "";
}
