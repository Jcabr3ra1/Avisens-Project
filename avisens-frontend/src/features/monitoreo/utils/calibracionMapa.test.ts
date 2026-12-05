import { describe, expect, it } from "vitest";
import {
  aCoordenadasDeBd,
  calcularCambiosCalibracion,
  deBdAMapa,
  mensajeDeRechazo,
  type PosicionGuardada,
} from "./calibracionMapa";

const dims = { ancho: 12, largo: 30 };
const sinGuardar = new Map<number, PosicionGuardada>();

describe("aCoordenadasDeBd", () => {
  it("el centro del galpón es la mitad de cada dimensión", () => {
    expect(aCoordenadasDeBd({ id: 1, x: 0, z: 0, altura: 1.4 }, dims)).toEqual({
      coordenada_x: 6,
      coordenada_y: 15,
      altura_metros: 1.4,
    });
  });

  it("nunca devuelve negativos ni se sale del galpón", () => {
    const fuera = aCoordenadasDeBd({ id: 1, x: -50, z: 99, altura: -2 }, dims);
    expect(fuera).toEqual({ coordenada_x: 0, coordenada_y: 30, altura_metros: 0 });
  });

  it("redondea a dos decimales", () => {
    const r = aCoordenadasDeBd({ id: 1, x: 0.123456, z: 0, altura: 1.23456 }, dims);
    expect(r.coordenada_x).toBe(6.12);
    expect(r.altura_metros).toBe(1.23);
  });
});

describe("deBdAMapa", () => {
  it("convierte de esquina a centrado", () => {
    expect(deBdAMapa(3, 12)).toBe(-3);
    expect(deBdAMapa(6, 12)).toBe(0);
  });

  it("devuelve null si el sensor no tiene posición guardada", () => {
    expect(deBdAMapa(null, 12)).toBeNull();
    expect(deBdAMapa(undefined, 12)).toBeNull();
  });

  it("ida y vuelta conserva la posición", () => {
    const x = deBdAMapa(9.5, 12) as number;
    expect(aCoordenadasDeBd({ id: 1, x, z: 0, altura: 1 }, dims).coordenada_x).toBe(9.5);
  });
});

describe("calcularCambiosCalibracion", () => {
  const guardado = new Map<number, PosicionGuardada>([
    [1, { x: 6, y: 15, altura: 1.4 }],
    [2, { x: 3, y: 5, altura: 2 }],
  ]);
  const puntos = [
    { id: 1, x: 0, z: 0, altura: 1.4 },
    { id: 2, x: -3, z: -10, altura: 2 },
  ];

  it("sin cambios no envía nada", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: dims,
      dimensionesGuardadas: dims,
      puntos,
      guardados: guardado,
    });
    expect(r).toEqual({ galpon: null, sensores: [] });
  });

  it("si cambia el largo, solo envía el largo", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: { ancho: 12, largo: 40 },
      dimensionesGuardadas: dims,
      puntos: [],
      guardados: guardado,
    });
    expect(r.galpon).toEqual({ largo_metros: 40 });
  });

  it("solo envía el sensor que se movió", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: dims,
      dimensionesGuardadas: dims,
      puntos: [puntos[0], { id: 2, x: 1, z: -10, altura: 2 }],
      guardados: guardado,
    });
    expect(r.sensores).toEqual([
      { id: 2, payload: { coordenada_x: 7, coordenada_y: 5, altura_metros: 2 } },
    ]);
  });

  it("un cambio de altura también cuenta", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: dims,
      dimensionesGuardadas: dims,
      puntos: [{ id: 1, x: 0, z: 0, altura: 2.5 }],
      guardados: guardado,
    });
    expect(r.sensores.map((s) => s.id)).toEqual([1]);
  });

  it("un sensor sin posición guardada se incluye aunque no se haya movido", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: dims,
      dimensionesGuardadas: dims,
      puntos: [{ id: 9, x: 2.4, z: 0, altura: 1.4 }],
      guardados: sinGuardar,
    });
    expect(r.sensores).toHaveLength(1);
  });

  it("dimensiones nunca guardadas (null) se envían", () => {
    const r = calcularCambiosCalibracion({
      dimensiones: dims,
      dimensionesGuardadas: { ancho: null, largo: null },
      puntos: [],
      guardados: sinGuardar,
    });
    expect(r.galpon).toEqual({ ancho_metros: 12, largo_metros: 30 });
  });
});

describe("mensajeDeRechazo", () => {
  it("lee el mensaje del backend, sea texto o lista", () => {
    expect(mensajeDeRechazo({ response: { data: { message: "No permitido" } } })).toBe("No permitido");
    expect(mensajeDeRechazo({ response: { data: { message: ["a", "b"] } } })).toBe("a; b");
  });

  it("devuelve vacío si no hay mensaje", () => {
    expect(mensajeDeRechazo(new Error("x"))).toBe("");
    expect(mensajeDeRechazo(null)).toBe("");
  });
});
