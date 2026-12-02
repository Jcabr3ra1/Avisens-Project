import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  fueraDeTolerancia,
  PesajesService,
  pesoEsperadoDelDia,
} from './pesajes.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('PesajesService', () => {
  let service: PesajesService;

  const prisma = {
    pesaje: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    lote: { findFirst: jest.fn(), findUnique: jest.fn() },
    curvaGeneticaVersion: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  };

  const admin = { id: 1, rol: 'Administrador' };
  const propietario = { id: 5, rol: 'Propietario' };
  const operario = { id: 8, rol: 'Operario', organizacion_id: 10 };

  const dtoCrear = {
    lote_id: 3,
    fecha: '2026-08-08',
    peso_promedio_g: 1850,
  };

  const dataDe = (mock: jest.Mock): Record<string, unknown> => {
    const calls = mock.mock.calls as Array<[{ data: Record<string, unknown> }]>;
    return calls[0][0].data;
  };
  const whereDe = (mock: jest.Mock): Record<string, unknown> => {
    const calls = mock.mock.calls as Array<
      [{ where: Record<string, unknown> }]
    >;
    return calls[0][0].where;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PesajesService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = module.get<PesajesService>(PesajesService);

    prisma.$transaction.mockResolvedValue([[], 0]);
    // Por defecto el lote 3 es del propietario 5.
    prisma.lote.findUnique.mockResolvedValue({
      id: 3,
      galpon: { granja: { propietario_id: 5 } },
    });
    prisma.lote.findFirst.mockResolvedValue({ id: 3 });
  });

  afterEach(() => jest.clearAllMocks());

  describe('crear', () => {
    it('crea el pesaje y toma el usuario_id del token, no del DTO', async () => {
      prisma.pesaje.create.mockResolvedValue({ id: 1 });

      await service.crear(dtoCrear, propietario);

      expect(prisma.pesaje.create).toHaveBeenCalled();
      const data = dataDe(prisma.pesaje.create);
      // El autor sale del solicitante (token), no del cuerpo.
      expect(data.usuario_id).toBe(propietario.id);
      // La fecha (string del DTO) se convierte a Date para Prisma.
      expect(data.fecha).toBeInstanceOf(Date);
    });

    it('un Propietario no puede registrar en un lote ajeno (403)', async () => {
      prisma.lote.findUnique.mockResolvedValue({
        id: 3,
        galpon: { granja: { propietario_id: 999 } },
      });

      await expect(service.crear(dtoCrear, propietario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.pesaje.create).not.toHaveBeenCalled();
    });

    it('rechaza (404) si el lote no existe', async () => {
      prisma.lote.findUnique.mockResolvedValue(null);

      await expect(service.crear(dtoCrear, admin)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.pesaje.create).not.toHaveBeenCalled();
    });

    it('permite registrar al Operario en un lote de su galpón asignado', async () => {
      prisma.pesaje.create.mockResolvedValue({ id: 1 });

      await service.crear(dtoCrear, operario);

      expect(dataDe(prisma.pesaje.create).usuario_id).toBe(operario.id);
      expect(prisma.lote.findFirst).toHaveBeenCalledWith({
        where: {
          id: dtoCrear.lote_id,
          galpon: {
            activo: true,
            granja: {
              activa: true,
              organizacion_id: 10,
              organizacion: { activa: true },
            },
            usuarios_galpones: {
              some: { usuario_id: operario.id, activa: true },
            },
          },
        },
        select: { id: true },
      });
    });

    it('rechaza al Operario sin asignación activa al lote', async () => {
      prisma.lote.findFirst.mockResolvedValue(null);

      await expect(service.crear(dtoCrear, operario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.pesaje.create).not.toHaveBeenCalled();
    });
  });

  describe('listar', () => {
    it('un Propietario solo ve pesajes de sus lotes', async () => {
      await service.listar(propietario, { page: 1, limit: 10 });

      expect(whereDe(prisma.pesaje.findMany).lote).toEqual({
        galpon: { granja: { propietario_id: 5 } },
      });
    });

    it('un Admin no filtra por dueño', async () => {
      await service.listar(admin, { page: 1, limit: 10 });

      expect(whereDe(prisma.pesaje.findMany)).toBeUndefined();
    });

    it('desempata por id -- fecha es solo el dia, varios pesajes del mismo dia empatan', async () => {
      await service.listar(admin, { page: 1, limit: 10 });

      const calls = prisma.pesaje.findMany.mock.calls as Array<
        [{ orderBy: unknown }]
      >;
      expect(calls[0][0].orderBy).toEqual([{ fecha: 'desc' }, { id: 'desc' }]);
    });
  });

  describe('obtener', () => {
    it('un Propietario no puede ver un pesaje ajeno (403)', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        lote: { galpon: { granja: { propietario_id: 999 } } },
      });

      await expect(service.obtener(1, propietario)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rechaza (404) si el pesaje no existe', async () => {
      prisma.pesaje.findUnique.mockResolvedValue(null);

      await expect(service.obtener(1, admin)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('HU-26: desviación frente al peso esperado', () => {
    const loteConCurva = () =>
      prisma.lote.findUnique.mockResolvedValue({
        id: 3,
        fecha_ingreso: new Date('2026-08-01T00:00:00Z'),
        sexo: 'mixto',
        linea_genetica_id: 2,
        galpon: { granja: { propietario_id: 5 } },
      });

    it('sin objetivo escrito toma el de la curva genética del día de vida', async () => {
      loteConCurva();
      // 2026-08-08 es el día 8 de vida.
      prisma.curvaGeneticaVersion.findFirst.mockResolvedValue({
        puntos: [
          { dia: 7, peso_esperado_g: 180 },
          { dia: 8, peso_esperado_g: 210 },
        ],
      });
      prisma.pesaje.create.mockResolvedValue({ id: 1 });

      await service.crear({ ...dtoCrear, peso_promedio_g: 180 }, propietario);

      const data = dataDe(prisma.pesaje.create);
      expect(data.peso_objetivo_g).toBe(210);
      // 180 g frente a 210 g es -14 %: fuera de ±7 %.
      expect(data.alerta_generada).toBe(true);
    });

    it('respeta el objetivo que escribió quien registra', async () => {
      loteConCurva();
      prisma.pesaje.create.mockResolvedValue({ id: 1 });

      await service.crear(
        { ...dtoCrear, peso_promedio_g: 1850, peso_objetivo_g: 1900 },
        propietario,
      );

      expect(prisma.curvaGeneticaVersion.findFirst).not.toHaveBeenCalled();
      const data = dataDe(prisma.pesaje.create);
      expect(data.peso_objetivo_g).toBe(1900);
      expect(data.alerta_generada).toBe(false);
    });

    it('sin línea genética no inventa un objetivo', async () => {
      prisma.pesaje.create.mockResolvedValue({ id: 1 });
      await service.crear(dtoCrear, propietario);
      const data = dataDe(prisma.pesaje.create);
      expect(data.peso_objetivo_g).toBeUndefined();
      expect(data.alerta_generada).toBe(false);
    });

    it('al corregir el peso recalcula la marca', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        peso_promedio_g: 1850,
        peso_objetivo_g: 2000,
        lote: { galpon: { granja: { propietario_id: 5 } } },
      });
      prisma.pesaje.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { peso_promedio_g: 1700 }, propietario);

      expect(dataDe(prisma.pesaje.update).alerta_generada).toBe(true);
    });

    it('pesoEsperadoDelDia interpola entre puntos y no sale de la curva', () => {
      const puntos = [
        { dia: 7, peso: 180 },
        { dia: 14, peso: 460 },
      ];
      expect(pesoEsperadoDelDia(puntos, 7)).toBe(180);
      expect(pesoEsperadoDelDia(puntos, 10)).toBe(300);
      expect(pesoEsperadoDelDia(puntos, 20)).toBeNull();
    });

    it('fueraDeTolerancia usa ±7 %', () => {
      expect(fueraDeTolerancia(1070, 1000)).toBe(false);
      expect(fueraDeTolerancia(1071, 1000)).toBe(true);
      expect(fueraDeTolerancia(929, 1000)).toBe(true);
      expect(fueraDeTolerancia(1000, null)).toBe(false);
    });
  });

  describe('actualizar', () => {
    it('actualiza cuando el pesaje es del solicitante', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        lote: { galpon: { granja: { propietario_id: 5 } } },
      });
      prisma.pesaje.update.mockResolvedValue({ id: 1 });

      await service.actualizar(1, { observaciones: 'Ok' }, propietario);

      expect(prisma.pesaje.update).toHaveBeenCalled();
    });

    it('al mover a otro lote, re-valida que el nuevo sea suyo (403)', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        lote: { galpon: { granja: { propietario_id: 5 } } },
      });
      prisma.lote.findUnique.mockResolvedValue({
        id: 9,
        galpon: { granja: { propietario_id: 999 } },
      });

      await expect(
        service.actualizar(1, { lote_id: 9 }, propietario),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.pesaje.update).not.toHaveBeenCalled();
    });
  });

  describe('eliminar', () => {
    it('elimina (borrado físico) cuando es dueño', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        lote: { galpon: { granja: { propietario_id: 5 } } },
      });
      prisma.pesaje.delete.mockResolvedValue({ id: 1 });

      const res = await service.eliminar(1, propietario);

      expect(res).toEqual({ id: 1, eliminado: true });
    });

    it('un Propietario no puede eliminar un pesaje ajeno (403)', async () => {
      prisma.pesaje.findUnique.mockResolvedValue({
        id: 1,
        lote: { galpon: { granja: { propietario_id: 999 } } },
      });

      await expect(service.eliminar(1, propietario)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.pesaje.delete).not.toHaveBeenCalled();
    });
  });
});
