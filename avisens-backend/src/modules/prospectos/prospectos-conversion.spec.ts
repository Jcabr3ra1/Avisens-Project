import { ProspectosService } from './prospectos.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { PrismaService } from '../../prisma/prisma.service';

jest.mock('bcrypt', () => ({ hash: jest.fn().mockResolvedValue('hash_temporal') }));

describe('Conversión CRM con organización (HU-42.1)', () => {
  const prisma = {
    rol: { findUnique: jest.fn() },
    organizacion: { create: jest.fn() },
    usuario: { findUnique: jest.fn(), create: jest.fn() },
    granja: { create: jest.fn() },
    prospecto: { findUnique: jest.fn(), update: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const dto = {
    nombre_completo: 'María López',
    cedula: '1098765432',
    organizacion_nombre: 'Avícola La Esperanza',
    organizacion_nit: '900123456-7',
    organizacion_plan: 'pro',
    granja_nombre: 'La Esperanza',
  };
  let service: ProspectosService;
  const argumentoDe = (mock: jest.Mock): { data: Record<string, unknown>; where?: { id: number } } =>
    (mock.mock.calls as Array<[{ data: Record<string, unknown>; where?: { id: number } }]>)[0][0];

  beforeEach(() => {
    jest.resetAllMocks();
    // El hash es externo a la transacción; no se prueba el algoritmo criptográfico aquí.
    jest.requireMock<{ hash: jest.Mock }>('bcrypt').hash.mockResolvedValue('hash_temporal');
    prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma));
    prisma.prospecto.findUnique.mockResolvedValue({ id: 7, estado: 'calificado' });
    prisma.$queryRaw.mockResolvedValue([{ estado: 'calificado' }]);
    prisma.rol.findUnique.mockResolvedValue({ id: 2, nombre: 'Propietario' });
    prisma.organizacion.create.mockResolvedValue({ id: 10 });
    prisma.usuario.findUnique.mockResolvedValue(null);
    prisma.usuario.create.mockResolvedValue({ id: 99, organizacion_id: 10 });
    prisma.granja.create.mockResolvedValue({ id: 20 });
    prisma.prospecto.update.mockResolvedValue({ id: 7, estado: 'cerrado' });
    const db = prisma as unknown as PrismaService;
    service = new ProspectosService(db, new UsuariosService(db));
  });

  it('guarda el NIT y plan y vincula propietario, granja y lead en la misma transacción', async () => {
    const resultado = await service.convertir(7, dto, { id: 1, rol: 'Administrador' });

    expect(prisma.organizacion.create).toHaveBeenCalledWith({
      data: { nombre: 'Avícola La Esperanza', nit: '900123456-7', plan: 'pro' },
      select: { id: true },
    });
    expect(argumentoDe(prisma.usuario.create).data).toMatchObject({
      rol_id: 2, organizacion_id: 10, username: 'maria.lopez',
      password_hash: 'hash_temporal',
      seguridad_cuenta: { create: { debe_cambiar_password: true } },
    });
    expect(argumentoDe(prisma.granja.create).data).toMatchObject({ propietario_id: 99, organizacion_id: 10 });
    expect(argumentoDe(prisma.prospecto.update).where).toEqual({ id: 7 });
    expect(argumentoDe(prisma.prospecto.update).data).toMatchObject({ usuario_convertido_id: 99, estado: 'cerrado' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [sql, prospectoId] = (prisma.$queryRaw.mock.calls as Array<[TemplateStringsArray, number]>)[0];
    expect(sql.join('?')).toContain('SELECT estado FROM prospectos WHERE id = ? FOR UPDATE');
    expect(prospectoId).toBe(7);
    expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(prisma.organizacion.create.mock.invocationCallOrder[0]);
    expect(resultado.credenciales_iniciales).toBeDefined();
  });

  it.each([
    { estadoBloqueado: [{ estado: 'cerrado' }], mensaje: 'Este prospecto ya esta cerrado' },
    { estadoBloqueado: [], mensaje: 'Prospecto no encontrado' },
  ])('vuelve a validar el prospecto tras el bloqueo: $mensaje', async ({ estadoBloqueado, mensaje }) => {
    // La lectura inicial vio un prospecto abierto, pero pudo cambiar antes
    // de que esta transacción adquiriera el bloqueo de su fila.
    prisma.$queryRaw.mockResolvedValue(estadoBloqueado);

    await expect(service.convertir(7, dto, { id: 1, rol: 'Administrador' })).rejects.toThrow(mensaje);

    expect(prisma.organizacion.create).not.toHaveBeenCalled();
    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.granja.create).not.toHaveBeenCalled();
    expect(prisma.prospecto.update).not.toHaveBeenCalled();
  });

  it('no cierra el lead ni crea usuario y granja si falla el alta de organización', async () => {
    const error = new Error('NIT duplicado');
    prisma.organizacion.create.mockRejectedValue(error);

    await expect(service.convertir(7, dto, { id: 1, rol: 'Administrador' })).rejects.toBe(error);

    expect(prisma.usuario.create).not.toHaveBeenCalled();
    expect(prisma.granja.create).not.toHaveBeenCalled();
    expect(prisma.prospecto.update).not.toHaveBeenCalled();
  });
});
