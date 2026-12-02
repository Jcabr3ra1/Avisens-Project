import { BadRequestException } from '@nestjs/common';
import { ProspectosService } from './prospectos.service';
import { PrismaService } from '../../prisma/prisma.service';
import { UsuariosService } from '../usuarios/usuarios.service';

describe('filtros comerciales HU-08', () => {
  const prisma = {
    prospecto: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn() },
    $transaction: jest.fn().mockResolvedValue([[], 0]),
  };
  const service = new ProspectosService(
    prisma as unknown as PrismaService,
    {} as UsuariosService,
  );
  beforeEach(() => jest.clearAllMocks());
  const filtros = {
    page: 1,
    limit: 20,
    fecha_desde: '2026-11-01',
    fecha_hasta: '2026-11-02',
    puntaje_min: 0,
    puntaje_max: 6,
  };
  it('lista y CSV comparten límites de días colombianos y puntajes inclusivos', async () => {
    await service.listar(filtros);
    await service.exportarCsv(filtros);
    const esperado = {
      estado: {
        notIn: ['en_proceso', 'abandonado', 'cancelado', 'sin_consentimiento'],
      },
      fecha_inicio: {
        gte: new Date('2026-11-01T05:00:00Z'),
        lt: new Date('2026-11-03T05:00:00Z'),
      },
      OR: [{ puntaje_total: { gte: 0, lte: 6 } }, { puntaje_total: null }],
    };
    expect(prisma.prospecto.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: esperado }),
    );
    expect(prisma.prospecto.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ where: esperado }),
    );
    expect(prisma.prospecto.count).toHaveBeenCalledWith({ where: esperado });
  });
  it('incluye todos los estados cuando la bandeja lo solicita', async () => {
    await service.listar({ page: 1, limit: 20, incluir_todos_estados: true });
    expect(prisma.prospecto.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });
  it('excluye el puntaje no calculado al pedir un mínimo positivo', async () => {
    await service.exportarCsv({ ...filtros, puntaje_min: 1 });
    const calls = prisma.prospecto.findMany.mock.calls as Array<
      [{ where: { OR: unknown } }]
    >;
    expect(calls[0][0].where.OR).toEqual([
      { puntaje_total: { gte: 1, lte: 6 } },
    ]);
  });
  it('rechaza rangos invertidos antes de consultar', async () => {
    await expect(
      service.listar({ ...filtros, fecha_hasta: '2026-10-31' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.exportarCsv({ ...filtros, puntaje_min: 7 }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.prospecto.findMany).not.toHaveBeenCalled();
  });
});
