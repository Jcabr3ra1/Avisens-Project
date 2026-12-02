import {
  desviacionPorcentual,
  mensajeLecturaFueraDeRango,
} from './mensaje-lectura';

describe('mensajeLecturaFueraDeRango (HU-22, escenario 1)', () => {
  it('incluye galpón, zona, variable, valor, rango y desviación', () => {
    expect(
      mensajeLecturaFueraDeRango({
        variable: 'temperatura',
        unidad: '°C',
        galpon: 'la paz',
        zona: 'Norte',
        valor: 35,
        minimo: 20,
        maximo: 30,
      }),
    ).toBe(
      'Temperatura fuera del rango en la paz, zona Norte: 35 °C (rango 20–30 °C, desviación +16,7 %).',
    );
  });

  it('sin zona ni unidad sigue siendo legible', () => {
    expect(
      mensajeLecturaFueraDeRango({
        variable: 'Humedad',
        galpon: 'lola',
        valor: 45,
        minimo: 60,
        maximo: 70,
      }),
    ).toBe('Humedad fuera del rango en lola: 45 (rango 60–70, desviación -25 %).');
  });
});

describe('desviacionPorcentual', () => {
  it('se mide contra el límite que se cruzó', () => {
    expect(desviacionPorcentual(35, 20, 30)).toBeCloseTo(16.67, 1);
    expect(desviacionPorcentual(15, 20, 30)).toBe(-25);
  });

  it('no divide entre cero', () => {
    expect(desviacionPorcentual(-2, 0, 10)).toBe(0);
  });
});
