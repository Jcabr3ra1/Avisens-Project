import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ProspectosService } from './prospectos.service';
import { PrismaService } from '../../prisma/prisma.service';
import { UsuariosService } from '../usuarios/usuarios.service';

describe('ProspectosService', () => {
  let service: ProspectosService;

  const usuarios = { altaDeUsuario: jest.fn() };

  const prisma = {
    prospecto: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    usuario: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  const argsDe = (mock: jest.Mock) =>
    (mock.mock.calls as Array<[Record<string, unknown>]>)[0][0];

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProspectosService,
        { provide: PrismaService, useValue: prisma },
        { provide: UsuariosService, useValue: usuarios },
      ],
    }).compile();
    service = module.get<ProspectosService>(ProspectosService);

    prisma.$transaction.mockResolvedValue([[], 0]);
    prisma.prospecto.updateMany.mockResolvedValue({ count: 1 });
  });

  describe('listar', () => {
    it('ordena por puntaje descendente para que los calientes salgan primero', async () => {
      await service.listar({ page: 1, limit: 20 });

      expect(argsDe(prisma.prospecto.findMany).orderBy).toEqual([
        { puntaje_total: 'desc' },
        { fecha_inicio: 'desc' },
        { id: 'asc' },
      ]);
    });

    it('oculta por defecto a quienes no terminaron la conversación', async () => {
      await service.listar({ page: 1, limit: 20 });
      expect(argsDe(prisma.prospecto.findMany).where).toEqual(
        { estado: { notIn: ['en_proceso', 'abandonado', 'cancelado', 'sin_consentimiento'] } },
      );
      expect(argsDe(prisma.prospecto.count).where).toEqual(
        { estado: { notIn: ['en_proceso', 'abandonado', 'cancelado', 'sin_consentimiento'] } },
      );
    });

    it('si piden un estado concreto lo respeta, también el de una conversación sin terminar', async () => {
      await service.listar({ page: 1, limit: 20, estado: 'en_proceso' });
      expect(argsDe(prisma.prospecto.findMany).where).toEqual({
        estado: 'en_proceso',
      });
    });

    it('combina los filtros que si llegan', async () => {
      await service.listar({
        page: 1,
        limit: 20,
        clasificacion: 'caliente',
        estado: 'calificado',
        sin_asignar: true,
      });

      expect(argsDe(prisma.prospecto.findMany).where).toEqual({
        clasificacion: 'caliente',
        estado: 'calificado',
        asesor_asignado_id: null,
      });
    });

    it('comparte los filtros de fecha y puntaje con el CSV, tratando el puntaje nulo como cero', async () => {
      const filtros = {
        page: 1,
        limit: 20,
        fecha_desde: '2026-11-01',
        fecha_hasta: '2026-11-30',
        puntaje_max: 0,
      };

      await service.listar(filtros);
      const whereLista = argsDe(prisma.prospecto.findMany).where;
      expect(whereLista).toMatchObject({
        fecha_inicio: {
          gte: new Date('2026-11-01T00:00:00-05:00'),
          lt: new Date('2026-12-01T00:00:00-05:00'),
        },
        OR: [{ puntaje_total: { lte: 0 } }, { puntaje_total: null }],
      });

      prisma.prospecto.findMany.mockResolvedValue([]);
      await service.exportarCsv(filtros);
      const llamadas = prisma.prospecto.findMany.mock.calls as Array<
        [{ where: unknown }]
      >;
      const whereCsv = llamadas[1]?.[0].where;
      expect(whereCsv).toEqual(whereLista);
    });

    it('rechaza rangos de fecha o puntaje invertidos antes de consultar', async () => {
      await expect(
        service.listar({
          page: 1,
          limit: 20,
          fecha_desde: '2026-11-30',
          fecha_hasta: '2026-11-01',
        }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.listar({ page: 1, limit: 20, puntaje_min: 8, puntaje_max: 2 }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.prospecto.findMany).not.toHaveBeenCalled();
    });

    it('sin_asignar en false no filtra por asesor', async () => {
      await service.listar({ page: 1, limit: 20, sin_asignar: false });
      expect(argsDe(prisma.prospecto.findMany).where).toEqual(
        { estado: { notIn: ['en_proceso', 'abandonado', 'cancelado', 'sin_consentimiento'] } },
      );
    });

    it('no expone datos personales de mas en la lista', async () => {
      await service.listar({ page: 1, limit: 20 });

      const seleccion = argsDe(prisma.prospecto.findMany).select as Record<
        string,
        boolean
      >;
      expect(seleccion.documento).toBeUndefined();
      expect(seleccion.email).toBeUndefined();
      expect(seleccion.ip_origen).toBeUndefined();
      expect(seleccion.sesion_id).toBeUndefined();
      expect(seleccion.telefono).toBe(true);
      expect(seleccion.contacto_decisor).toBeUndefined();
    });

    it('trae lo que la bandeja necesita para priorizar sin abrir cada prospecto', async () => {
      await service.listar({ page: 1, limit: 20 });

      const seleccion = argsDe(prisma.prospecto.findMany).select as Record<
        string,
        boolean
      >;
      for (const campo of [
        'ultima_actividad',
        'accion_siguiente',
        'fecha_callback',
        'senal_caliente',
        'resultado_cierre',
      ]) {
        expect(seleccion[campo]).toBe(true);
      }
    });

    it('pagina con skip y take', async () => {
      await service.listar({ page: 3, limit: 10 });
      const args = argsDe(prisma.prospecto.findMany);
      expect(args.skip).toBe(20);
      expect(args.take).toBe(10);
    });
  });

  describe('exportarCsv', () => {
    it.each([
      ['=1+1', "'=1+1"],
      ['+1+1', "'+1+1"],
      ['-1+1', "'-1+1"],
      ['@SUM(1)', "'@SUM(1)"],
      ['  =1+1', "'  =1+1"],
      ['\t=1+1', "'\t=1+1"],
      ['\r=1+1', '"\'\r=1+1"'],
      ['\n=1+1', '"\'\n=1+1"'],
      ['\ttexto', "'\ttexto"],
      ['\rtexto', '"\'\rtexto"'],
      ['\ntexto', '"\'\ntexto"'],
      ['＝1+1', "'＝1+1"],
      ['=SUM(1,2)', '"\'=SUM(1,2)"'],
      ['=HYPERLINK("url")', '"\'=HYPERLINK(""url"")"'],
    ])('neutraliza el texto externo %j conservando su contenido', async (nombre, celda) => {
      prisma.prospecto.findMany.mockResolvedValue([{ id: 1, nombre }]);

      const csv = await service.exportarCsv({ page: 1, limit: 20 });

      expect(csv.slice(csv.indexOf('\n') + 1)).toBe(`1,${celda},,,,,,,,,,`);
    });

    it('conserva números, fechas, vacíos y el escape del texto ordinario', async () => {
      prisma.prospecto.findMany.mockResolvedValue([{
        id: 1,
        nombre: 'Ana',
        nombre_granja: 'Granja, "Norte"\nColombia',
        telefono: '+573001234567',
        municipio: 'Bogotá',
        canal_origen: 'whatsapp',
        puntaje_total: -1,
        clasificacion: 'frio',
        estado: 'calificado',
        asesor_asignado_id: null,
        fecha_inicio: new Date('2026-12-02T05:00:00.000Z'),
        fecha_finalizacion: null,
      }]);

      const csv = await service.exportarCsv({ page: 1, limit: 20 });

      expect(csv).toBe('\ufeffid,nombre,nombre_granja,telefono,municipio,canal_origen,puntaje_total,clasificacion,estado,asesor_asignado_id,fecha_inicio,fecha_finalizacion\n'
        + '1,Ana,"Granja, ""Norte""\nColombia",\'+573001234567,Bogotá,whatsapp,-1,frio,calificado,,2026-12-02T05:00:00.000Z,');
    });
  });

  describe('obtener', () => {
    it('lanza NotFound cuando no existe', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(null);
      await expect(service.obtener(1)).rejects.toThrow(NotFoundException);
    });

    it('omite el sesion_id, que es la credencial de la conversacion', async () => {
      prisma.prospecto.findUnique.mockResolvedValue({ id: 1, respuestas: [] });

      await service.obtener(1);

      expect(argsDe(prisma.prospecto.findUnique).omit).toEqual({
        sesion_id: true,
      });
    });
  });

  describe('asignar', () => {
    const calificado = {
      id: 5,
      estado: 'calificado',
      clasificacion: 'caliente',
    };
    const asesor = {
      id: 1,
      nombre_completo: 'Ana Gomez',
      rol: { nombre: 'Administrador' },
    };

    it('lanza NotFound cuando el prospecto no existe', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(null);
      await expect(service.asignar(5, 1)).rejects.toThrow(NotFoundException);
      expect(prisma.prospecto.updateMany).not.toHaveBeenCalled();
    });

    it('rechaza asignar un prospecto que no termino el cuestionario', async () => {
      prisma.prospecto.findUnique.mockResolvedValue({
        ...calificado,
        estado: 'en_proceso',
      });
      await expect(service.asignar(5, 1)).rejects.toThrow(BadRequestException);
      expect(prisma.prospecto.updateMany).not.toHaveBeenCalled();
    });

    it('rechaza un asesor inactivo o inexistente', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(calificado);
      prisma.usuario.findFirst.mockResolvedValue(null);

      await expect(service.asignar(5, 99)).rejects.toThrow(/administrador|asesor/);
      expect(prisma.usuario.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 99, activo: true } }),
      );
      expect(prisma.prospecto.updateMany).not.toHaveBeenCalled();
    });

    // Un prospecto es alguien que todavia NO es cliente. Un Propietario o un
    // Operario si lo son: asignarles un prospecto pondria a un cliente a
    // llevar las ventas de su proveedor, y le daria visibilidad sobre
    // prospectos que son competencia suya.
    it.each(['Propietario', 'Operario'])(
      'rechaza asignar el prospecto a un %s',
      async (rol) => {
        prisma.prospecto.findUnique.mockResolvedValue(calificado);
        prisma.usuario.findFirst.mockResolvedValue({
          id: 20,
          nombre_completo: 'Maria Lopez',
          rol: { nombre: rol },
        });

        await expect(service.asignar(5, 20)).rejects.toThrow(
          /no es administrador/,
        );
        expect(prisma.prospecto.updateMany).not.toHaveBeenCalled();
      },
    );

    it('el mensaje dice quien es, para que se entienda el rechazo', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(calificado);
      prisma.usuario.findFirst.mockResolvedValue({
        id: 20,
        nombre_completo: 'Maria Lopez',
        rol: { nombre: 'Propietario' },
      });

      await expect(service.asignar(5, 20)).rejects.toThrow(/Maria Lopez/);
    });

    it('pide el rol al buscar al asesor, no solo que exista', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(calificado);
      prisma.usuario.findFirst.mockResolvedValue(asesor);
      await service.asignar(5, 1);

      const args = (
        prisma.usuario.findFirst.mock.calls as Array<[{ select: object }]>
      )[0][0];
      expect(args.select).toHaveProperty('rol');
    });

    it('asigna y mueve el prospecto al estado asignado', async () => {
      prisma.prospecto.findUnique.mockResolvedValue(calificado);
      prisma.usuario.findFirst.mockResolvedValue(asesor);
      prisma.prospecto.update.mockResolvedValue({});

      const r = await service.asignar(5, 1);

      expect(argsDe(prisma.prospecto.updateMany)).toEqual({
        where: { id: 5, estado: { in: ['calificado', 'asignado'] } },
        data: { asesor_asignado_id: 1, estado: 'asignado' },
      });
      expect(r).toEqual({
        prospecto_id: 5,
        asesor_asignado_id: 1,
        clasificacion: 'caliente',
        asesor: 'Ana Gomez',
        admin: 'Ana Gomez',
        estado: 'asignado',
      });
    });

    it('permite reasignar un prospecto que ya está en rotación', async () => {
      prisma.prospecto.findUnique.mockResolvedValue({ ...calificado, estado: 'asignado' });
      prisma.usuario.findFirst.mockResolvedValue({ ...asesor, id: 2 });
      const resultado = await service.asignar(5, 2);

      expect(argsDe(prisma.prospecto.updateMany)).toEqual({
        where: { id: 5, estado: { in: ['calificado', 'asignado'] } },
        data: { asesor_asignado_id: 2, estado: 'asignado' },
      });
      expect(resultado.asesor_asignado_id).toBe(2);
    });

    it('no reabre un prospecto que se cerró durante la reasignación', async () => {
      prisma.prospecto.findUnique.mockResolvedValue({ ...calificado, estado: 'asignado' });
      prisma.usuario.findFirst.mockResolvedValue({ ...asesor, id: 2 });
      prisma.prospecto.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.asignar(5, 2)).rejects.toThrow(ConflictException);
      expect(argsDe(prisma.prospecto.updateMany).where).toEqual({
        id: 5,
        estado: { in: ['calificado', 'asignado'] },
      });
    });
  });
});
