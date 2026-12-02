import { DiagnosticoDispositivosJob } from './diagnostico-dispositivos.job';
import type { PrismaService } from '../../prisma/prisma.service';
import type { JobCoordinatorService } from '../../common/jobs/job-coordinator.service';
import type { AuditoriaService } from '../auditoria/auditoria.service';

describe('DiagnosticoDispositivosJob (HU-18, escenario 2)', () => {
  const ahora = new Date('2026-12-02T15:00:00Z');
  const findMany = jest.fn();
  const updateMany = jest.fn();
  const registrar = jest.fn();
  const prisma = {
    dispositivo: { findMany, updateMany },
  } as unknown as PrismaService;
  const job = new DiagnosticoDispositivosJob(
    prisma,
    {} as JobCoordinatorService,
    { registrar } as unknown as AuditoriaService,
  );

  afterEach(() => jest.clearAllMocks());

  it('busca solo dispositivos activos en línea sin reportar hace más de 120 s', async () => {
    findMany.mockResolvedValue([]);
    await job.marcarSinReporte(ahora);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          activo: true,
          estado: 'online',
          OR: [
            { ultima_conexion: null },
            { ultima_conexion: { lt: new Date('2026-12-02T14:58:00Z') } },
          ],
        },
      }),
    );
  });

  it('lo deja fuera de línea y registra el evento de diagnóstico', async () => {
    const ultima = new Date('2026-12-02T14:57:00Z');
    findMany.mockResolvedValue([
      {
        id: 3,
        nombre: 'ESP32 norte',
        galpon_id: 2,
        ultima_conexion: ultima,
        galpon: { nombre: 'la paz' },
      },
    ]);
    updateMany.mockResolvedValue({ count: 1 });

    await expect(job.marcarSinReporte(ahora)).resolves.toBe(1);

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 3, estado: 'online', ultima_conexion: ultima },
      data: { estado: 'offline' },
    });
    expect(registrar).toHaveBeenCalledWith({
      usuario_id: null,
      accion: 'diagnostico',
      entidad_afectada: 'dispositivos',
      registro_id: 3,
      datos_despues: {
        evento: 'lectura_desactualizada',
        detalle: 'El dispositivo ESP32 norte del galpón la paz dejó de reportar lecturas.',
        galpon_id: 2,
        ultima_conexion: ultima.toISOString(),
        segundos_sin_reporte: 180,
      },
    });
  });

  it('no registra nada si el dispositivo reportó mientras se revisaba', async () => {
    findMany.mockResolvedValue([
      {
        id: 3,
        nombre: 'ESP32 norte',
        galpon_id: 2,
        ultima_conexion: new Date('2026-12-02T14:57:00Z'),
        galpon: { nombre: 'la paz' },
      },
    ]);
    updateMany.mockResolvedValue({ count: 0 });

    await expect(job.marcarSinReporte(ahora)).resolves.toBe(0);
    expect(registrar).not.toHaveBeenCalled();
  });
});
