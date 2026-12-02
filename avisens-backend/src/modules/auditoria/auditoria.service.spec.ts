import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { AuditoriaService, filtroAuditoria } from './auditoria.service';
import { PrismaService } from '../../prisma/prisma.service';

describe('AuditoriaService', () => {
  let service: AuditoriaService;

  const prisma = {
    bitacoraAuditoria: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
    },
    usuario: { findMany: jest.fn() },
    organizacion: { findMany: jest.fn() },
    rol: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditoriaService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get<AuditoriaService>(AuditoriaService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('listar', () => {
    it('devuelve paginado y ordena por fecha_hora descendente', async () => {
      prisma.$transaction.mockResolvedValue([[{ id: 1 }], 1]);

      const res = await service.listar({ page: 1, limit: 10 });

      expect(res.meta.total).toBe(1);
      const args = (
        prisma.bitacoraAuditoria.findMany.mock.calls[0] as [
          { orderBy: Array<Record<string, string>> },
        ]
      )[0];
      expect(args.orderBy).toEqual([{ fecha_hora: 'desc' }, { id: 'desc' }]);
      expect(res.data).toEqual([{ id: 1, revisado: null }]);
    });
  });

  describe('filtros', () => {
    it('aplica el mismo filtro al listado y al conteo', async () => {
      prisma.$transaction.mockResolvedValue([[], 0]);

      await service.listar({
        page: 1,
        limit: 20,
        accion: 'eliminar',
        usuario_id: 3,
        organizacion_id: 8,
        rol: 'Propietario',
      });

      const where = {
        accion: 'eliminar',
        usuario_id: 3,
        usuario: { is: { organizacion_id: 8, rol: { is: { nombre: 'Propietario' } } } },
      };
      expect(prisma.bitacoraAuditoria.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where }),
      );
      expect(prisma.bitacoraAuditoria.count).toHaveBeenCalledWith({ where });
    });

    it('sin filtros no restringe nada', () => {
      expect(filtroAuditoria({ page: 1, limit: 20 })).toEqual({});
    });

    it('el rango de fechas incluye el día completo en hora de Colombia', () => {
      const where = filtroAuditoria({
        page: 1,
        limit: 20,
        desde: '2026-10-01',
        hasta: '2026-10-17',
        entidad: 'usuarios',
      });
      expect(where.entidad_afectada).toBe('usuarios');
      expect(where.fecha_hora).toEqual({
        gte: new Date('2026-10-01T05:00:00.000Z'),
        lte: new Date('2026-10-18T04:59:59.999Z'),
      });
    });

    it('acepta solo un extremo del rango', () => {
      expect(
        filtroAuditoria({ page: 1, limit: 20, hasta: '2026-10-17' }).fecha_hora,
      ).toEqual({
        lte: new Date('2026-10-18T04:59:59.999Z'),
      });
    });

    it('rechaza un rango invertido con un error de solicitud en español', () => {
      expect(() => filtroAuditoria({
        page: 1, limit: 20, desde: '2026-12-02', hasta: '2026-12-01',
      })).toThrow(new BadRequestException('La fecha desde debe ser anterior o igual a la fecha hasta'));
    });

    it('acepta un rango que abarca un solo día', () => {
      expect(filtroAuditoria({
        page: 1, limit: 20, desde: '2026-12-02', hasta: '2026-12-02',
      }).fecha_hora).toEqual({
        gte: new Date('2026-12-02T05:00:00.000Z'),
        lte: new Date('2026-12-03T04:59:59.999Z'),
      });
    });
  });

  describe('opciones', () => {
    it('devuelve las acciones, entidades y usuarios presentes en la bitácora', async () => {
      prisma.bitacoraAuditoria.groupBy
        .mockResolvedValueOnce([{ accion: 'crear' }, { accion: 'login' }])
        .mockResolvedValueOnce([{ entidad_afectada: 'auth' }]);
      prisma.usuario.findMany.mockResolvedValue([
        { id: 1, nombre_completo: 'Ana' },
      ]);
      prisma.organizacion.findMany.mockResolvedValue([{ id: 8, nombre: 'Granja' }]);
      prisma.rol.findMany.mockResolvedValue([{ nombre: 'Propietario' }]);

      await expect(service.opciones()).resolves.toEqual({
        acciones: ['crear', 'login'],
        entidades: ['auth'],
        usuarios: [{ id: 1, nombre_completo: 'Ana' }],
        organizaciones: [{ id: 8, nombre: 'Granja' }],
        roles: ['Propietario'],
      });
    });
  });

  it('deriva el estado de revisión aunque el evento relacionado no esté en la página', async () => {
    prisma.$transaction.mockResolvedValueOnce([
      [{ id: 1, accion: 'acceso_denegado' }, { id: 2, accion: 'acceso_denegado' }],
      2,
    ]);
    prisma.bitacoraAuditoria.findMany
      .mockReturnValueOnce(undefined)
      .mockResolvedValueOnce([{ registro_id: 1 }]);

    const { data } = await service.listar({ page: 1, limit: 20, rol: 'Operario' });
    expect(data.map(({ revisado }) => revisado)).toEqual([true, false]);
    expect(prisma.bitacoraAuditoria.findMany).toHaveBeenLastCalledWith({
      where: {
        accion: 'revisar_seguridad',
        entidad_afectada: 'bitacora_auditoria',
        registro_id: { in: [1, 2] },
      },
      select: { registro_id: true },
    });
  });

  it('exporta todos los resultados con los filtros y escapa fórmulas, comas, comillas y saltos', async () => {
    const query = {
      page: 2, limit: 1, accion: 'acceso_denegado', entidad: 'usuarios',
      usuario_id: 3, organizacion_id: 8, rol: 'Operario',
      desde: '2026-12-01', hasta: '2026-12-02',
    };
    const evento = {
      id: 1, accion: 'acceso_denegado', fecha_hora: new Date('2026-12-02'),
      usuario: {
        nombre_completo: '  =1+1', email: '\ttexto',
        rol: { nombre: 'Operario' },
        organizacion: { nombre: 'Granja, "Norte"\nColombia' },
      },
    };
    prisma.bitacoraAuditoria.findMany
      .mockResolvedValueOnce([evento, { ...evento, id: 2, usuario: null }])
      .mockResolvedValueOnce([{ registro_id: 1 }]);

    const csv = await service.exportarCsv(query);
    expect(prisma.bitacoraAuditoria.findMany).toHaveBeenNthCalledWith(1, {
      where: filtroAuditoria(query),
      select: {
        id: true,
        fecha_hora: true,
        accion: true,
        entidad_afectada: true,
        registro_id: true,
        ip_origen: true,
        user_agent: true,
        usuario: {
          select: {
            nombre_completo: true,
            email: true,
            rol: { select: { nombre: true } },
            organizacion: { select: { id: true, nombre: true } },
          },
        },
      },
      orderBy: [{ fecha_hora: 'desc' }, { id: 'desc' }],
    });
    expect(csv).toContain(`"'  =1+1","'\ttexto","Operario","Granja, ""Norte""\nColombia"`);
    expect(csv).toContain('"Revisado"\r\n"2",');
    expect(csv).toContain('"Pendiente de revisión"\r\n');
  });

  describe('revisar', () => {
    beforeEach(() => {
      prisma.$transaction.mockImplementationOnce(
        (operacion: (tx: typeof prisma) => Promise<unknown>) => operacion(prisma),
      );
    });

    it.each([
      { original: [], status: 404 },
      { original: [{ accion: 'login' }], status: 400 },
    ])('rechaza eventos no elegibles con estado $status', async ({ original, status }) => {
      prisma.$queryRaw.mockResolvedValueOnce(original);
      await expect(service.revisar(9, { usuario_id: 5 })).rejects.toMatchObject({ status });
      expect(prisma.bitacoraAuditoria.create).not.toHaveBeenCalled();
    });

    it('agrega una sola revisión vinculada al original al repetir la operación', async () => {
      prisma.$transaction.mockImplementationOnce(
        (operacion: (tx: typeof prisma) => Promise<unknown>) => operacion(prisma),
      );
      prisma.$queryRaw.mockResolvedValue([{ accion: 'acceso_denegado' }]);
      prisma.bitacoraAuditoria.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 12 });
      prisma.bitacoraAuditoria.create.mockResolvedValueOnce({ id: 12 });
      const autor = { usuario_id: 5, ip_origen: '127.0.0.1' };

      await expect(service.revisar(9, autor)).resolves.toEqual({ id: 9, revisado: true });
      await expect(service.revisar(9, autor)).resolves.toEqual({ id: 9, revisado: true });
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      expect(prisma.bitacoraAuditoria.create).toHaveBeenCalledTimes(1);
      expect(prisma.bitacoraAuditoria.create).toHaveBeenCalledWith({
        data: {
          accion: 'revisar_seguridad',
          entidad_afectada: 'bitacora_auditoria',
          registro_id: 9,
          ...autor,
        },
      });
    });
  });

  describe('registrar', () => {
    it('no lanza si el insert falla (la auditoria es resiliente)', async () => {
      prisma.bitacoraAuditoria.create.mockRejectedValue(new Error('db caida'));

      await expect(
        service.registrar({ accion: 'crear', entidad_afectada: 'lotes' }),
      ).resolves.toBeUndefined();
    });
  });
});
