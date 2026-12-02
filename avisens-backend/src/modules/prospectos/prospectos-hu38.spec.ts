import { BadRequestException, ExecutionContext } from '@nestjs/common';
import { ProspectosService } from './prospectos.service';
import { PrismaService } from '../../prisma/prisma.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { ProspectosAccesoGuard } from './prospectos-acceso.guard';
import { AuditoriaService } from '../auditoria/auditoria.service';

describe('HU-38 ficha y reactivación', () => {
  const prisma = {
    prospecto: { findUnique: jest.fn(), updateMany: jest.fn() },
    preguntaChatbot: { findFirst: jest.fn() },
  };
  const service = new ProspectosService(prisma as unknown as PrismaService, {} as UsuariosService);
  beforeEach(() => jest.resetAllMocks());
  it('solo marca pendiente la pregunta activa guardada, conservando respuestas e historial', async () => {
    const lead = { id: 4, estado: 'abandonado', ultima_pregunta: 'A3', respuestas: [{ codigo_pregunta: 'A1' }], interacciones: [{ mensaje: 'Hola' }] };
    prisma.prospecto.findUnique.mockResolvedValue(lead);
    prisma.preguntaChatbot.findFirst.mockResolvedValue({ codigo: 'A3', bloque: 'A', texto: '¿Cuántos galpones?' });
    expect(await service.obtener(4)).toMatchObject({ ...lead, pregunta_pendiente: { codigo: 'A3' } });
    expect(prisma.preguntaChatbot.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { codigo: 'A3', activa: true } }));
  });
  it('un lead finalizado no inventa pendientes', async () => {
    prisma.prospecto.findUnique.mockResolvedValue({ id: 4, estado: 'calificado', pregunta_actual: 'FIN' });
    expect(await service.obtener(4)).toMatchObject({ pregunta_pendiente: null });
    expect(prisma.preguntaChatbot.findFirst).not.toHaveBeenCalled();
  });
  it('reactiva desde la pregunta guardada y protege la transición concurrente', async () => {
    prisma.prospecto.findUnique.mockResolvedValue({ id: 4, estado: 'abandonado', ultima_pregunta: 'A3' });
    prisma.preguntaChatbot.findFirst.mockResolvedValue({ codigo: 'A3' });
    prisma.prospecto.updateMany.mockResolvedValue({ count: 1 });
    await service.reactivar(4);
    expect(prisma.prospecto.updateMany).toHaveBeenCalledWith({ where: { id: 4, estado: 'abandonado', ultima_pregunta: 'A3' }, data: { estado: 'en_proceso', pregunta_actual: 'A3', fecha_finalizacion: null } });
  });
  it('no pisa una transición concurrente del prospecto', async () => {
    prisma.prospecto.findUnique.mockResolvedValue({ id: 4, estado: 'abandonado', ultima_pregunta: 'A3' });
    prisma.preguntaChatbot.findFirst.mockResolvedValue({ codigo: 'A3' });
    prisma.prospecto.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.reactivar(4)).rejects.toThrow('El prospecto cambió');
  });
  it.each(['cerrado', 'calificado', 'sin_consentimiento'])('rechaza reactivar estado %s', async (estado) => {
    prisma.prospecto.findUnique.mockResolvedValue({ id: 4, estado, ultima_pregunta: 'A3' });
    await expect(service.reactivar(4)).rejects.toThrow(BadRequestException);
    expect(prisma.prospecto.updateMany).not.toHaveBeenCalled();
  });
  it('rechaza una pregunta que ya no existe o no está activa', async () => {
    prisma.prospecto.findUnique.mockResolvedValue({ id: 4, estado: 'abandonado', ultima_pregunta: 'A3' });
    prisma.preguntaChatbot.findFirst.mockResolvedValue(null);
    await expect(service.reactivar(4)).rejects.toThrow(BadRequestException);
  });
});

describe('HU-38 acceso CRM', () => {
  const auditoria = { registrar: jest.fn().mockResolvedValue(undefined) };
  const guard = new ProspectosAccesoGuard(auditoria as unknown as AuditoriaService);
  function contexto(rol: string): ExecutionContext {
    return { switchToHttp: () => ({ getRequest: () => ({ user: { id: 3, rol }, path: '/v1/prospectos', ip: '127.0.0.1', headers: {} }) }) } as unknown as ExecutionContext;
  }
  beforeEach(() => jest.clearAllMocks());
  it.each(['Propietario', 'Operario'])('deniega %s en español y registra identidad/ruta generadas en servidor', async (rol) => {
    await expect(guard.canActivate(contexto(rol))).rejects.toThrow(
      'Solo el Administrador puede acceder a los prospectos',
    );
    expect(auditoria.registrar).toHaveBeenCalledWith(expect.objectContaining({ usuario_id: 3, accion: 'acceso_denegado', entidad_afectada: 'prospectos', datos_despues: { rol, ruta: '/v1/prospectos' } }));
  });
  it('permite Administrador sin registrar denegación', async () => {
    expect(await guard.canActivate(contexto('Administrador'))).toBe(true);
    expect(auditoria.registrar).not.toHaveBeenCalled();
  });
});
