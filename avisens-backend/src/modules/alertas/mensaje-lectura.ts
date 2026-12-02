/**
 * HU-22, escenario 1: la notificación al operario lleva galpón, zona,
 * variable, valor actual, rango objetivo y desviación. El mensaje queda en la
 * alerta y en la notificación, así se lee igual en la campana, en el aviso
 * emergente de la web y en el push de la app.
 */
export interface LecturaFueraDeRango {
  variable: string;
  unidad?: string | null;
  galpon: string;
  zona?: string | null;
  valor: number;
  minimo: number;
  maximo: number;
}

const numero = (valor: number) =>
  valor.toLocaleString('es-CO', { maximumFractionDigits: 1 });

// Desviación respecto al límite que se cruzó: 35 °C con máximo 30 °C es
// +16,7 %; 15 °C con mínimo 20 °C es -25 %.
export function desviacionPorcentual(
  valor: number,
  minimo: number,
  maximo: number,
): number {
  const limite = valor > maximo ? maximo : minimo;
  if (limite === 0) return 0;
  return ((valor - limite) / Math.abs(limite)) * 100;
}

export function mensajeLecturaFueraDeRango(lectura: LecturaFueraDeRango): string {
  const unidad = lectura.unidad?.trim() ? ` ${lectura.unidad.trim()}` : '';
  const variable =
    lectura.variable.charAt(0).toUpperCase() + lectura.variable.slice(1);
  const lugar = lectura.zona?.trim()
    ? `${lectura.galpon}, zona ${lectura.zona.trim()}`
    : lectura.galpon;
  const desviacion = desviacionPorcentual(
    lectura.valor,
    lectura.minimo,
    lectura.maximo,
  );
  const signo = desviacion > 0 ? '+' : '';
  return (
    `${variable} fuera del rango en ${lugar}: ` +
    `${numero(lectura.valor)}${unidad} ` +
    `(rango ${numero(lectura.minimo)}–${numero(lectura.maximo)}${unidad}, ` +
    `desviación ${signo}${numero(desviacion)} %).`
  );
}
