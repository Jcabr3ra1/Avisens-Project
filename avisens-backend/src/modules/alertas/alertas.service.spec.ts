import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AlertasService } from './alertas.service';
import { PrismaService } from '../../prisma/prisma.service';
import { EstadoAlerta, Prisma } from '@prisma/client';
import { ROLES } from '../../common/auth/roles';
import type { Solicitante } from '../../common/auth/acceso';

describe('AlertasService', () => {
  let service: AlertasService;

  const prisma = {
    galpon: { findFirst: jest.fn(), findUnique: jest.fn() },
    lote: { findUnique: jest.fn(), findFirst: jest.fn() },
    sensor: { findUnique: jest.fn(), findMany: jest.fn() },
    umbralAmbiental: { findFirst: jest.fn() },
    medicion: { findMany: jest.fn() },
    registroMortalidad: { findMany: jest.fn() },
    consumoDiario: { findMany: jest.fn() },
    usuarioGalpon: { findMany: jest.fn() },
    notificacion: { createMany: jest.fn() },
    usuario: { findUnique: jest.fn() },
    alerta: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  const admin: Solicitante = { id: 1, rol: ROLES.ADMINISTRADOR };
  const propietario: Solicitante = { id: 5, rol: ROLES.PROPIETARIO };
  const operario: Solicitante = {
    id: 8,
    rol: ROLES.OPERARIO,
    organizacion_id: 10,
  };

  const galponDeOtro = { id: 1, granja: { propietario_id: 999 } };
  const galponPropio = { id: 1, granja: { propietario_id: propietario.id } };

  const alertaDe = (propietarioId: number) => ({
    id: 1,
    estado: 'abierta',
    galpon: { id: 1, granja: { id: 1, propietario_id: propietarioId } },
  });

  const dtoCrear = {
    galpon_id: 1,
    tipo: 'temperatura_alta',
    criticidad: 'alta',
    mensaje: 'Temperatura sobre el umbral',
  };

  const paginacion = { page: 1, limit: 10 };

  const soloDelPropietario = {
    galpon: { granja: { propietario_id: propietario.id } },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [AlertasService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<AlertasService>(AlertasService);
    prisma.$transaction.mockResolvedValue([[], 0]);
    // Por defecto la lectura anterior del sensor también estaba fuera de
    // rango, que es lo que exige el motor para crear una alerta (HU-22).
    prisma.medicion.findMany.mockResolvedValue([{ valor: 35 }, { valor: 35 }]);
  });

  describe('crear', () => {
    it('lanza Forbidden cuando el galpon no es del propietario', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponDeOtro);
      await expect(service.crear(dtoCrear, propietario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('crea la alerta cuando el galpon es del propietario', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.alerta.create.mockResolvedValue({ id: 1 });
      const r = await service.crear(dtoCrear, propietario);
      expect(r).toEqual({ id: 1 });
    });

    it('guarda origen "manual"', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.alerta.create.mockResolvedValue({ id: 1 });

      await service.crear(dtoCrear, propietario);

      const llamadas = prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >;
      expect(llamadas[0][0].data).toMatchObject({ origen: 'manual' });
    });

    it('lanza NotFound cuando el galpon no existe', async () => {
      prisma.galpon.findUnique.mockResolvedValue(null);
      await expect(service.crear(dtoCrear, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('no consulta lote ni sensor cuando el dto no los trae', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.alerta.create.mockResolvedValue({ id: 1 });

      await service.crear(dtoCrear, admin);

      expect(prisma.lote.findUnique).not.toHaveBeenCalled();
      expect(prisma.sensor.findUnique).not.toHaveBeenCalled();
    });

    it('lanza NotFound cuando el lote indicado no existe', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.lote.findUnique.mockResolvedValue(null);

      await expect(
        service.crear({ ...dtoCrear, lote_id: 9 }, admin),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('impide al propietario colgar la alerta de un lote ajeno', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.lote.findUnique.mockResolvedValue({
        id: 9,
        galpon: { granja: { propietario_id: 999 } },
      });

      await expect(
        service.crear({ ...dtoCrear, lote_id: 9 }, propietario),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('lanza NotFound cuando el sensor indicado no existe', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.sensor.findUnique.mockResolvedValue(null);

      await expect(
        service.crear({ ...dtoCrear, sensor_id: 3 }, admin),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('impide al propietario colgar la alerta de un sensor ajeno', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        galpon: { granja: { propietario_id: 999 } },
      });

      await expect(
        service.crear({ ...dtoCrear, sensor_id: 3 }, propietario),
      ).rejects.toThrow(ForbiddenException);
    });

    it('crea la alerta con lote y sensor propios', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);
      prisma.lote.findUnique.mockResolvedValue({
        id: 9,
        galpon: { granja: { propietario_id: propietario.id } },
      });
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        galpon: { granja: { propietario_id: propietario.id } },
      });
      prisma.alerta.create.mockResolvedValue({ id: 1 });

      const r = await service.crear(
        { ...dtoCrear, lote_id: 9, sensor_id: 3 },
        propietario,
      );

      expect(r).toEqual({ id: 1 });
      expect(prisma.lote.findUnique).toHaveBeenCalled();
      expect(prisma.sensor.findUnique).toHaveBeenCalled();
    });
  });

  describe('evaluarLectura', () => {
    // semana_vida elige el rango ambiental del galpón. Se cuenta desde el día
    // de vida, que empieza en 1, así que la primera semana va del día 1 al 7.
    // Sin el ajuste, el día 7 caería en la semana siguiente y se compararía
    // contra el umbral equivocado un día antes cada semana.
    describe('semana de vida con la que busca el umbral', () => {
      const prepararSensorConLote = (fechaIngreso: Date) => {
        prisma.sensor.findUnique.mockResolvedValue({
          id: 3,
          tipo: 'Temperatura',
          galpon_id: 1,
          galpon: {
            nombre: 'Galpón Norte',
            granja: { propietario_id: 5 },
            lotes: [{ fecha_ingreso: fechaIngreso }],
          },
        });
        prisma.umbralAmbiental.findFirst.mockResolvedValue(null);
      };

      const semanaConsultada = (): number => {
        const llamadas = prisma.umbralAmbiental.findFirst.mock
          .calls as unknown as Array<[{ where: { semana_vida: { lte: number } } }]>;
        return llamadas[0][0].where.semana_vida.lte;
      };

      // La configuración cubre las semanas 0 a 6. Un lote en la semana 8
      // debe compararse con el último umbral configurado, no quedarse sin
      // umbral y sin alertas.
      it('pide la semana del lote o la última configurada antes de ella', async () => {
        prepararSensorConLote(new Date('2026-08-01T00:00:00.000Z'));
        await service.evaluarLectura(3, 25, new Date('2026-09-26T15:00:00Z'));
        const llamadas = prisma.umbralAmbiental.findFirst.mock
          .calls as unknown as Array<[{ where: { semana_vida: { lte: number } }; orderBy: unknown }]>;
        expect(llamadas[0][0].where.semana_vida).toEqual({ lte: 8 });
        expect(llamadas[0][0].orderBy).toEqual({ semana_vida: 'desc' });
      });

      it('el día 1 y el día 7 caen en la semana 0', async () => {
        prepararSensorConLote(new Date('2026-08-01T00:00:00.000Z'));
        await service.evaluarLectura(3, 25, new Date('2026-08-01T15:00:00Z'));
        expect(semanaConsultada()).toBe(0);

        jest.clearAllMocks();
        prepararSensorConLote(new Date('2026-08-01T00:00:00.000Z'));
        await service.evaluarLectura(3, 25, new Date('2026-08-07T15:00:00Z'));
        expect(semanaConsultada()).toBe(0);
      });

      it('el día 8 ya es la semana 1', async () => {
        prepararSensorConLote(new Date('2026-08-01T00:00:00.000Z'));
        await service.evaluarLectura(3, 25, new Date('2026-08-08T15:00:00Z'));
        expect(semanaConsultada()).toBe(1);
      });

      // A las 02:00 UTC en la granja son las 21:00 del día anterior.
      it('usa el día de la granja, no el del servidor', async () => {
        prepararSensorConLote(new Date('2026-08-01T00:00:00.000Z'));
        await service.evaluarLectura(3, 25, new Date('2026-08-08T02:00:00Z'));
        expect(semanaConsultada()).toBe(0);
      });
    });

    it('crea una alerta y notifica cuando una lectura supera el umbral', async () => {
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        tipo: 'Temperatura',
        unidad_medida: '°C',
        zona: { nombre: 'Cría' },
        galpon_id: 1,
        galpon: {
          nombre: 'Galpón Norte',
          granja: { propietario_id: 5 },
          lotes: [],
        },
      });
      prisma.umbralAmbiental.findFirst.mockResolvedValue({
        valor_minimo: 20,
        valor_maximo: 30,
        criticidad: 'alta',
      });
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({
        id: 12,
        mensaje: 'Temperatura fuera del rango seguro en Galpón Norte.',
      });
      prisma.usuarioGalpon.findMany.mockResolvedValue([{ usuario_id: 8 }]);

      await service.evaluarLectura(3, 35, new Date('2026-08-30T12:00:00Z'));

      const llamadasCrear = prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >;
      const llamadasNotificar = prisma.notificacion.createMany.mock
        .calls as unknown as Array<[{ data: Array<Record<string, unknown>> }]>;
      const llamadaCrear = llamadasCrear[0]?.[0];
      const llamadaNotificar = llamadasNotificar[0]?.[0];

      expect(llamadaCrear?.data).toMatchObject({
        sensor_id: 3,
        galpon_id: 1,
        criticidad: 'alta',
        valor_detectado: 35,
        // HU-22: galpón, zona, variable, valor, rango y desviación.
        mensaje:
          'Temperatura fuera del rango en Galpón Norte, zona Cría: 35 °C (rango 20–30 °C, desviación +16,7 %).',
      });
      expect(llamadaNotificar?.data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ usuario_id: 5, referencia_id: 12 }),
          expect.objectContaining({ usuario_id: 8, referencia_id: 12 }),
        ]),
      );
    });

    it('busca "existente" solo entre alertas automaticas', async () => {
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        tipo: 'Temperatura',
        galpon_id: 1,
        galpon: {
          nombre: 'Galpón Norte',
          granja: { propietario_id: 5 },
          lotes: [],
        },
      });
      prisma.umbralAmbiental.findFirst.mockResolvedValue({
        valor_minimo: 20,
        valor_maximo: 30,
        criticidad: 'alta',
      });
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({ id: 20 });
      prisma.usuarioGalpon.findMany.mockResolvedValue([]);

      await service.evaluarLectura(3, 35);

      const llamadasExistente = prisma.alerta.findFirst.mock
        .calls as unknown as Array<[{ where: Record<string, unknown> }]>;
      expect(llamadasExistente[0][0].where).toMatchObject({
        origen: 'automatica',
      });
    });

    it('crea la alerta automatica con origen "automatica"', async () => {
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        tipo: 'Temperatura',
        galpon_id: 1,
        galpon: {
          nombre: 'Galpón Norte',
          granja: { propietario_id: 5 },
          lotes: [],
        },
      });
      prisma.umbralAmbiental.findFirst.mockResolvedValue({
        valor_minimo: 20,
        valor_maximo: 30,
        criticidad: 'alta',
      });
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({ id: 21 });
      prisma.usuarioGalpon.findMany.mockResolvedValue([]);

      await service.evaluarLectura(3, 35);

      const llamadasCrear = prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >;
      expect(llamadasCrear[0][0].data).toMatchObject({
        origen: 'automatica',
      });
    });

    it('actualiza la alerta abierta sin crear una duplicada', async () => {
      prisma.sensor.findUnique.mockResolvedValue({
        id: 3,
        tipo: 'Temperatura',
        galpon_id: 1,
        galpon: {
          nombre: 'Galpón Norte',
          granja: { propietario_id: 5 },
          lotes: [],
        },
      });
      prisma.umbralAmbiental.findFirst.mockResolvedValue({
        valor_minimo: 20,
        valor_maximo: 30,
        criticidad: 'alta',
      });
      prisma.alerta.findFirst.mockResolvedValue({ id: 12 });

      await service.evaluarLectura(3, 35);

      expect(prisma.alerta.create).not.toHaveBeenCalled();
      expect(prisma.alerta.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 12 },
          data: {
            valor_detectado: 35,
            mensaje:
              'Temperatura fuera del rango en Galpón Norte: 35 (rango 20–30, desviación +16,7 %).',
          },
        }),
      );
    });

    describe('dos lecturas seguidas fuera de rango (HU-22, escenario 3)', () => {
      const prepararFueraDeRango = () => {
        prisma.sensor.findUnique.mockResolvedValue({
          id: 3,
          tipo: 'Temperatura',
          galpon_id: 1,
          galpon: { nombre: 'Galpón Norte', granja: { propietario_id: 5 }, lotes: [] },
        });
        prisma.umbralAmbiental.findFirst.mockResolvedValue({
          valor_minimo: 20,
          valor_maximo: 30,
          criticidad: 'alta',
        });
        prisma.alerta.findFirst.mockResolvedValue(null);
        prisma.alerta.create.mockResolvedValue({ id: 30, mensaje: 'x' });
        prisma.usuarioGalpon.findMany.mockResolvedValue([]);
      };

      it('una lectura aislada fuera de rango no crea alerta', async () => {
        prepararFueraDeRango();
        prisma.medicion.findMany.mockResolvedValue([{ valor: 35 }]);

        const resultado = await service.evaluarLectura(3, 35);

        expect(resultado).toBeNull();
        expect(prisma.alerta.create).not.toHaveBeenCalled();
      });

      it('si la lectura anterior estaba en rango, espera la siguiente', async () => {
        prepararFueraDeRango();
        prisma.medicion.findMany.mockResolvedValue([{ valor: 35 }, { valor: 25 }]);

        const resultado = await service.evaluarLectura(3, 35);

        expect(resultado).toBeNull();
        expect(prisma.alerta.create).not.toHaveBeenCalled();
      });

      it('con la anterior también fuera de rango, crea la alerta', async () => {
        prepararFueraDeRango();
        prisma.medicion.findMany.mockResolvedValue([{ valor: 35 }, { valor: 33 }]);

        await service.evaluarLectura(3, 35);

        expect(prisma.alerta.create).toHaveBeenCalledTimes(1);
      });

      it('busca las dos últimas lecturas del sensor hasta la hora de esta', async () => {
        prepararFueraDeRango();
        const fecha = new Date('2026-12-02T15:00:00Z');

        await service.evaluarLectura(3, 35, fecha);

        expect(prisma.medicion.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { sensor_id: 3, fecha_hora: { lte: fecha } },
            orderBy: { fecha_hora: 'desc' },
            take: 2,
          }),
        );
      });

      it('si ya hay una alerta abierta, la actualiza sin esperar otra lectura', async () => {
        prepararFueraDeRango();
        prisma.alerta.findFirst.mockResolvedValue({ id: 12 });
        prisma.medicion.findMany.mockResolvedValue([{ valor: 35 }]);

        await service.evaluarLectura(3, 35);

        expect(prisma.alerta.update).toHaveBeenCalled();
        expect(prisma.medicion.findMany).not.toHaveBeenCalled();
      });
    });
  });

  describe('evaluarMortalidad (HU-27, escenario 2)', () => {
    const fecha = new Date('2026-08-10');
    const loteDe = (cantidad: number) => ({
      id: 3,
      cantidad_inicial: cantidad,
      galpon_id: 1,
      galpon: { nombre: 'Galpón Norte', granja: { propietario_id: 5 } },
    });

    beforeEach(() => {
      prisma.lote.findUnique.mockResolvedValue(loteDe(1000));
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({ id: 70, mensaje: 'x' });
      prisma.usuarioGalpon.findMany.mockResolvedValue([]);
    });

    it('no alerta con la mortalidad dentro de los topes', async () => {
      prisma.registroMortalidad.findMany.mockResolvedValue([
        { fecha, cantidad_aves: 5 },
      ]);

      expect(await service.evaluarMortalidad(3, fecha)).toBeNull();
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('alerta cuando la del día supera el 0,5 % del lote', async () => {
      prisma.registroMortalidad.findMany.mockResolvedValue([
        { fecha, cantidad_aves: 4 },
        { fecha, cantidad_aves: 3 },
      ]);

      await service.evaluarMortalidad(3, fecha);

      const datos = (prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >)[0][0].data;
      expect(datos).toMatchObject({
        tipo: 'mortalidad',
        origen: 'automatica',
        lote_id: 3,
        valor_detectado: 0.7,
        valor_umbral: 0.5,
      });
      expect(String(datos.mensaje)).toContain('últimos 7 días');
      expect(prisma.notificacion.createMany).toHaveBeenCalled();
    });

    it('alerta cuando la acumulada supera el 3 %', async () => {
      prisma.registroMortalidad.findMany.mockResolvedValue([
        { fecha: new Date('2026-07-20'), cantidad_aves: 31 },
        { fecha, cantidad_aves: 1 },
      ]);

      await service.evaluarMortalidad(3, fecha);

      const datos = (prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >)[0][0].data;
      expect(datos).toMatchObject({ valor_detectado: 3.2, valor_umbral: 3 });
    });

    it('la tendencia lista las aves de cada uno de los últimos 7 días', async () => {
      prisma.registroMortalidad.findMany.mockResolvedValue([
        { fecha: new Date('2026-08-04'), cantidad_aves: 2 },
        { fecha: new Date('2026-08-09'), cantidad_aves: 1 },
        { fecha, cantidad_aves: 6 },
      ]);

      await service.evaluarMortalidad(3, fecha);

      const datos = (prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: { mensaje: string } }]
      >)[0][0].data;
      expect(datos.mensaje).toContain('Aves muertas en los últimos 7 días: 2, 0, 0, 0, 0, 1, 6.');
    });

    it('con una alerta de mortalidad abierta en el lote la actualiza', async () => {
      prisma.registroMortalidad.findMany.mockResolvedValue([
        { fecha, cantidad_aves: 9 },
      ]);
      prisma.alerta.findFirst.mockResolvedValue({ id: 15 });

      await service.evaluarMortalidad(3, fecha);

      expect(prisma.alerta.create).not.toHaveBeenCalled();
      expect(prisma.alerta.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 15 } }),
      );
    });
  });

  describe('evaluarAguaBaja (HU-28, escenario 2)', () => {
    const fecha = new Date('2026-08-10');

    beforeEach(() => {
      prisma.lote.findUnique.mockResolvedValue({
        galpon_id: 1,
        galpon: { nombre: 'Galpón Norte', granja: { propietario_id: 5 } },
      });
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({ id: 80, mensaje: 'x' });
      prisma.usuarioGalpon.findMany.mockResolvedValue([]);
    });

    it('sin días anteriores no hay promedio y no avisa', async () => {
      prisma.consumoDiario.findMany.mockResolvedValue([]);

      expect(await service.evaluarAguaBaja(3, fecha, 10)).toEqual({
        aguaBaja: false,
        alerta: null,
      });
    });

    it('con el agua en el 70 % o más del promedio no avisa', async () => {
      prisma.consumoDiario.findMany.mockResolvedValue([
        { agua_litros: 100 },
        { agua_litros: 100 },
      ]);

      const resultado = await service.evaluarAguaBaja(3, fecha, 70);

      expect(resultado.aguaBaja).toBe(false);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('por debajo del 70 % del promedio crea la alerta y avisa', async () => {
      prisma.consumoDiario.findMany.mockResolvedValue([
        { agua_litros: 100 },
        { agua_litros: 120 },
      ]);

      const resultado = await service.evaluarAguaBaja(3, fecha, 60);

      expect(resultado.aguaBaja).toBe(true);
      const datos = (prisma.alerta.create.mock.calls as unknown as Array<
        [{ data: Record<string, unknown> }]
      >)[0][0].data;
      expect(datos).toMatchObject({
        tipo: 'agua_baja',
        lote_id: 3,
        valor_detectado: 60,
        valor_umbral: 77,
      });
      expect(String(datos.mensaje)).toContain('bebederos');
      expect(prisma.notificacion.createMany).toHaveBeenCalled();
    });

    it('compara con los 7 días anteriores a la fecha, sin contarla', async () => {
      prisma.consumoDiario.findMany.mockResolvedValue([]);

      await service.evaluarAguaBaja(3, fecha, 60);

      expect(prisma.consumoDiario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            lote_id: 3,
            fecha: { gte: new Date('2026-08-03'), lt: fecha },
            agua_litros: { gt: 0 },
          },
        }),
      );
    });
  });

  describe('listar', () => {
    it('el administrador ve todas las alertas', async () => {
      await service.listar(admin, paginacion);
      expect(prisma.alerta.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });

    it('el propietario solo ve las de sus granjas', async () => {
      await service.listar(propietario, paginacion);
      expect(prisma.alerta.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: soloDelPropietario }),
      );
      expect(prisma.alerta.count).toHaveBeenCalledWith({
        where: soloDelPropietario,
      });
    });

    it('el Operario solo ve alertas de galpones asignados', async () => {
      await service.listar(operario, paginacion);

      expect(prisma.alerta.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            galpon: {
              activo: true,
              granja: {
                activa: true,
                organizacion_id: 10,
                organizacion: { activa: true },
              },
              usuarios_galpones: {
                some: { usuario_id: 8, activa: true },
              },
            },
          },
        }),
      );
    });
  });

  describe('obtener', () => {
    it('lanza NotFound cuando la alerta no existe', async () => {
      prisma.alerta.findUnique.mockResolvedValue(null);
      await expect(service.obtener(99, admin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('lanza Forbidden cuando la alerta es de otra granja', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(999));
      await expect(service.obtener(1, propietario)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('devuelve la alerta propia', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      const r = await service.obtener(1, propietario);
      expect(r.id).toBe(1);
    });
  });

  describe('actualizar', () => {
    const conAlertaPropia = () =>
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));

    const datosDeLaLlamada = () => {
      const [args] = prisma.alerta.update.mock.calls[0] as [
        { data: Record<string, unknown> },
      ];
      return args.data;
    };

    it('lanza NotFound cuando el responsable asignado no existe', async () => {
      conAlertaPropia();
      prisma.usuario.findUnique.mockResolvedValue(null);

      await expect(
        service.actualizar(1, { responsable_id: 42 }, propietario),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.alerta.update).not.toHaveBeenCalled();
    });

    it('asigna el responsable cuando el usuario existe', async () => {
      conAlertaPropia();
      prisma.usuario.findUnique.mockResolvedValue({ id: 42 });
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { responsable_id: 42 }, admin);

      expect(datosDeLaLlamada()).toEqual({ responsable_id: 42 });
    });

    it('permite desasignar el responsable con null, sin consultar usuarios', async () => {
      conAlertaPropia();
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { responsable_id: null }, admin);

      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
      expect(datosDeLaLlamada()).toEqual({ responsable_id: null });
    });

    it('lanza NotFound cuando el usuario a escalar no existe', async () => {
      conAlertaPropia();
      prisma.usuario.findUnique.mockResolvedValue(null);

      await expect(
        service.actualizar(1, { escalado_a_id: 42 }, admin),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.alerta.update).not.toHaveBeenCalled();
    });

    it('permite desasignar el escalado con null', async () => {
      conAlertaPropia();
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { escalado_a_id: null }, admin);

      expect(prisma.usuario.findUnique).not.toHaveBeenCalled();
      expect(datosDeLaLlamada()).toEqual({ escalado_a_id: null });
    });

    it('convierte las fechas de texto a Date', async () => {
      conAlertaPropia();
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(
        1,
        {
          fecha_aceptacion: '2026-08-25T10:00:00.000Z',
          fecha_cierre: '2026-08-25T12:00:00.000Z',
        },
        admin,
      );

      const data = datosDeLaLlamada();
      expect(data.fecha_aceptacion).toBeInstanceOf(Date);
      expect(data.fecha_cierre).toBeInstanceOf(Date);
    });

    it('convierte una fecha vacia en null en vez de una fecha invalida', async () => {
      conAlertaPropia();
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { fecha_cierre: '' }, admin);

      expect(datosDeLaLlamada()).toEqual({ fecha_cierre: null });
    });

    it('con un dto vacio no escribe nada y devuelve la alerta tal cual', async () => {
      conAlertaPropia();

      const r = await service.actualizar(1, {}, admin);

      expect(prisma.alerta.update).not.toHaveBeenCalled();
      expect(r.id).toBe(1);
    });

    it('asigna el escalado cuando el usuario existe', async () => {
      conAlertaPropia();
      prisma.usuario.findUnique.mockResolvedValue({ id: 42 });
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { escalado_a_id: 42 }, admin);

      expect(datosDeLaLlamada()).toEqual({ escalado_a_id: 42 });
    });

    it('escribe estado y accion correctiva cuando vienen en el dto', async () => {
      conAlertaPropia();
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.actualizar(
        1,
        {
          estado: EstadoAlerta.cerrada,
          accion_correctiva: 'Se ajusto la ventilacion',
        },
        admin,
      );

      expect(datosDeLaLlamada()).toEqual({
        estado: EstadoAlerta.cerrada,
        accion_correctiva: 'Se ajusto la ventilacion',
      });
    });

    it('impide al propietario actualizar una alerta ajena', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(999));

      await expect(
        service.actualizar(1, { estado: EstadoAlerta.cerrada }, propietario),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.alerta.update).not.toHaveBeenCalled();
    });
  });

  describe('aceptar', () => {
    it('pasa a en_proceso y deja al solicitante como responsable', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.aceptar(1, propietario);

      const [args] = prisma.alerta.update.mock.calls[0] as [
        {
          data: {
            estado: string;
            responsable_id: number;
            fecha_aceptacion: Date;
          };
        },
      ];
      expect(args.data.estado).toBe('en_proceso');
      expect(args.data.responsable_id).toBe(propietario.id);
      expect(args.data.fecha_aceptacion).toBeInstanceOf(Date);
    });

    it('impide aceptar una alerta ajena', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(999));
      await expect(service.aceptar(1, propietario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.alerta.update).not.toHaveBeenCalled();
    });
  });

  describe('cerrar', () => {
    it('pasa a cerrada y guarda la accion correctiva', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.cerrar(
        1,
        { accion_correctiva: 'Se abrio la cortina' },
        admin,
      );

      const [args] = prisma.alerta.update.mock.calls[0] as [
        {
          data: {
            estado: string;
            accion_correctiva: string;
            fecha_cierre: Date;
          };
        },
      ];
      expect(args.data.estado).toBe('cerrada');
      expect(args.data.accion_correctiva).toBe('Se abrio la cortina');
      expect(args.data.fecha_cierre).toBeInstanceOf(Date);
    });

    it('impide cerrar una alerta ajena', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(999));
      await expect(
        service.cerrar(1, { accion_correctiva: 'x' }, propietario),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('escalar', () => {
    it('asigna el escalado y pasa a en_proceso', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      prisma.usuario.findUnique.mockResolvedValue({ id: 42 });
      prisma.alerta.update.mockResolvedValue({ id: 1 });

      await service.escalar(1, 42, admin);

      const [args] = prisma.alerta.update.mock.calls[0] as [
        { data: { escalado_a_id: number; estado: string } },
      ];
      expect(args.data.escalado_a_id).toBe(42);
      expect(args.data.estado).toBe('en_proceso');
    });

    it('lanza NotFound cuando el usuario a escalar no existe', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      prisma.usuario.findUnique.mockResolvedValue(null);

      await expect(service.escalar(1, 42, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.alerta.update).not.toHaveBeenCalled();
    });
  });

  describe('eliminar', () => {
    it('borra fisicamente la alerta del propietario', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(propietario.id));
      prisma.alerta.delete.mockResolvedValue({ id: 1 });

      const r = await service.eliminar(1, propietario);

      expect(r).toEqual({ id: 1, eliminado: true });
    });

    it('impide borrar una alerta ajena', async () => {
      prisma.alerta.findUnique.mockResolvedValue(alertaDe(999));
      await expect(service.eliminar(1, propietario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.alerta.delete).not.toHaveBeenCalled();
    });
  });

  describe('obtenerEstadisticas', () => {
    const contadores = (
      total: number,
      abiertas: number,
      enProceso: number,
      cerradas: number,
      criticas: number,
    ) => {
      prisma.alerta.count
        .mockResolvedValueOnce(total)
        .mockResolvedValueOnce(abiertas)
        .mockResolvedValueOnce(enProceso)
        .mockResolvedValueOnce(cerradas)
        .mockResolvedValueOnce(criticas);
    };

    it('calcula la tasa de resolucion sobre el total', async () => {
      contadores(10, 3, 2, 5, 4);

      const r = await service.obtenerEstadisticas(admin);

      expect(r).toEqual({
        total: 10,
        abiertas: 3,
        en_proceso: 2,
        cerradas: 5,
        criticas: 4,
        tasa_resolucion: 50,
      });
    });

    it('devuelve tasa 0 sin alertas, sin dividir entre cero', async () => {
      contadores(0, 0, 0, 0, 0);

      const r = await service.obtenerEstadisticas(admin);

      expect(r.tasa_resolucion).toBe(0);
      expect(Number.isNaN(r.tasa_resolucion)).toBe(false);
    });

    it('el propietario solo cuenta las alertas de sus granjas', async () => {
      contadores(0, 0, 0, 0, 0);

      await service.obtenerEstadisticas(propietario);

      expect(prisma.alerta.count).toHaveBeenCalledWith({
        where: soloDelPropietario,
      });
      expect(prisma.alerta.count).toHaveBeenCalledWith({
        where: { ...soloDelPropietario, estado: 'abierta' },
      });
      // Contaba 'critica', que ningún camino automático escribe. Ahora cuenta
      // 'alta', que es el techo del cálculo desde umbrales: si no, el tablero
      // decía cero mientras había lecturas muy fuera de rango.
      expect(prisma.alerta.count).toHaveBeenCalledWith({
        where: { ...soloDelPropietario, criticidad: { in: ['alta'] } },
      });
    });
  });

  describe('obtenerPorGalpon', () => {
    it('filtra por el galpon indicado', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponPropio);

      await service.obtenerPorGalpon(1, propietario, paginacion);

      expect(prisma.alerta.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { galpon_id: 1 } }),
      );
    });

    it('impide consultar un galpon ajeno', async () => {
      prisma.galpon.findUnique.mockResolvedValue(galponDeOtro);

      await expect(
        service.obtenerPorGalpon(1, propietario, paginacion),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('obtenerPorLote', () => {
    it('filtra por el lote indicado', async () => {
      prisma.lote.findUnique.mockResolvedValue({
        id: 9,
        galpon: { granja: { propietario_id: propietario.id } },
      });

      await service.obtenerPorLote(9, propietario, paginacion);

      expect(prisma.alerta.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { lote_id: 9 } }),
      );
    });

    it('impide consultar un lote ajeno', async () => {
      prisma.lote.findUnique.mockResolvedValue({
        id: 9,
        galpon: { granja: { propietario_id: 999 } },
      });

      await expect(
        service.obtenerPorLote(9, propietario, paginacion),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('revisarSensoresSinDatos', () => {
    const ahora = new Date('2026-11-30T12:00:00.000Z');
    const haceSegundos = (s: number) => new Date(ahora.getTime() - s * 1000);
    const sensorBase = {
      id: 1,
      tipo: 'temperatura',
      canal: 'gpio:26',
      galpon_id: 1,
      galpon: { nombre: 'Galpón 1', granja: { propietario_id: 5 } },
    };

    beforeEach(() => {
      prisma.sensor.findMany.mockResolvedValue([sensorBase]);
      prisma.alerta.findFirst.mockResolvedValue(null);
      prisma.alerta.create.mockResolvedValue({ id: 50, mensaje: 'sin datos' });
      prisma.alerta.updateMany.mockResolvedValue({ count: 0 });
      prisma.lote.findFirst.mockResolvedValue({ id: 7 });
      prisma.usuarioGalpon.findMany.mockResolvedValue([]);
      prisma.notificacion.createMany.mockResolvedValue({ count: 0 });
    });

    it('abre una alerta automática cuando la última medición pasó el umbral', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { sensor_id: 1, fecha_hora: haceSegundos(100) },
      ]);
      const r = await service.revisarSensoresSinDatos(45, ahora);
      expect(r).toEqual({ revisados: 1, sin_datos: 1, cerradas: 0 });
      expect(prisma.alerta.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            sensor_id: 1,
            tipo: 'sensor_sin_datos',
            origen: 'automatica',
            criticidad: 'media',
            valor_detectado: 100,
          }) as unknown,
        }),
      );
    });

    it('no duplica: si ya hay una abierta solo actualiza los segundos', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { sensor_id: 1, fecha_hora: haceSegundos(100) },
      ]);
      prisma.alerta.findFirst.mockResolvedValue({ id: 9 });
      await service.revisarSensoresSinDatos(45, ahora);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
      expect(prisma.alerta.update).toHaveBeenCalledWith({
        where: { id: 9 },
        data: { valor_detectado: 100 },
      });
    });

    it('no abre alerta si el sensor reportó dentro del umbral y cierra las abiertas', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { sensor_id: 1, fecha_hora: haceSegundos(10) },
      ]);
      const r = await service.revisarSensoresSinDatos(45, ahora);
      expect(r.sin_datos).toBe(0);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
      expect(prisma.alerta.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ tipo: 'sensor_sin_datos' }) as unknown,
        }),
      );
    });

    it('ignora un sensor que nunca ha medido', async () => {
      prisma.$queryRaw.mockResolvedValue([{ sensor_id: 1, fecha_hora: null }]);
      const r = await service.revisarSensoresSinDatos(45, ahora);
      expect(r.sin_datos).toBe(0);
      expect(prisma.alerta.create).not.toHaveBeenCalled();
    });

    it('no falla si el sensor ya tiene otra alerta automática abierta (índice único)', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { sensor_id: 1, fecha_hora: haceSegundos(100) },
      ]);
      prisma.alerta.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );
      await expect(
        service.revisarSensoresSinDatos(45, ahora),
      ).resolves.toEqual({ revisados: 1, sin_datos: 1, cerradas: 0 });
      expect(prisma.notificacion.createMany).not.toHaveBeenCalled();
    });

    it('evaluarLectura cierra la alerta de sin datos antes de abrir la de rango', async () => {
      prisma.sensor.findUnique.mockResolvedValue({
        id: 1,
        tipo: 'temperatura',
        galpon_id: 1,
        galpon: {
          nombre: 'Galpón 1',
          granja: { propietario_id: 5 },
          lotes: [],
        },
      });
      prisma.umbralAmbiental.findFirst.mockResolvedValue({
        valor_minimo: 20,
        valor_maximo: 26,
        criticidad: 'alta',
      });
      prisma.alerta.create.mockResolvedValue({ id: 2, mensaje: 'fuera de rango' });
      await service.evaluarLectura(1, 40, ahora);
      expect(prisma.alerta.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            sensor_id: 1,
            tipo: 'sensor_sin_datos',
          }) as unknown,
        }),
      );
      expect(
        prisma.alerta.updateMany.mock.invocationCallOrder[0],
      ).toBeLessThan(prisma.alerta.create.mock.invocationCallOrder[0]);
    });
  });
});
