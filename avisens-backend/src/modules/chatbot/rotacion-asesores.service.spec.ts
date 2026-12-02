import type { PrismaService } from '../../prisma/prisma.service';
import { RotacionAsesoresService } from './rotacion-asesores.service';

const calificacion = {
  puntaje_total: 8,
  clasificacion: 'caliente',
  accion_siguiente: 'VISITA_PRESENCIAL',
  senal_caliente: false,
  pregunta_actual: 'FIN',
};

function prospecto(id: number) {
  return {
    id,
    pregunta_actual: 'CONFIRMAR',
    estado: 'en_proceso',
    asesor_asignado_id: null as number | null,
    fecha_finalizacion: null as Date | null,
  };
}

function escenario(equipo = [{ id: 10 }, { id: 20 }, { id: 30 }]) {
  const registros = new Map([4, 3, 2, 1].map((id) => [id, prospecto(id)]));
  const turnos: Array<{ id: number; datos_despues: { asesor_id: number } }> =
    [];
  let cola = Promise.resolve();
  const findMany = jest.fn().mockResolvedValue(equipo);
  const buscarTurno = jest.fn(() => turnos.at(-1) ?? null);
  const registrarTurno = jest.fn(
    ({ data }: { data: { datos_despues: { asesor_id: number } } }) => {
      const turno = {
        id: turnos.length + 1,
        datos_despues: data.datos_despues,
      };
      turnos.push(turno);
      return turno;
    },
  );
  const update = jest.fn(
    ({
      where,
      data,
    }: {
      where: { id: number };
      data: Partial<ReturnType<typeof prospecto>>;
    }) => {
      const actualizado = { ...prospecto(where.id), ...data };
      registros.set(where.id, actualizado);
      return actualizado;
    },
  );

  // Simula la espera del bloqueo hasta que la transacción previa hace commit.
  const queryRol = jest.fn((sql: string, nombre: unknown) => {
    expect(sql).toContain('FOR UPDATE');
    expect(nombre).toBe('Administrador');
  });
  const crearTx = (bloquear: () => Promise<void>) => ({
    $queryRaw: async (partes: TemplateStringsArray, valor: unknown) => {
      const sql = partes.join('?');
      if (!sql.includes('FROM roles')) return [];
      queryRol(sql, valor);
      await bloquear();
      return [{ id: 5 }];
    },
    usuario: { findMany },
    bitacoraAuditoria: { findFirst: buscarTurno, create: registrarTurno },
    prospecto: {
      findUnique: ({ where }: { where: { id: number } }) =>
        registros.get(where.id),
      update,
    },
  });
  const prisma = {
    $transaction: async (
      operacion: (tx: ReturnType<typeof crearTx>) => Promise<unknown>,
    ) => {
      let liberar: (() => void) | undefined;
      const tx = crearTx(() => {
        const anterior = cola;
        cola = new Promise<void>((resolver) => {
          liberar = resolver;
        });
        return anterior;
      });
      try {
        return await operacion(tx);
      } finally {
        liberar?.();
      }
    },
  };

  return {
    servicio: new RotacionAsesoresService(prisma as unknown as PrismaService),
    registros,
    queryRol,
    findMany,
    update,
    buscarTurno,
    registrarTurno,
  };
}

describe('RotacionAsesoresService', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['cerrado', 'convertido'])(
    'conserva el turno cuando el prospecto anterior queda %s',
    async (estado) => {
      const { servicio, registros } = escenario([{ id: 10 }, { id: 20 }]);
      await servicio.cerrarCalificacion(4, calificacion);
      registros.set(4, {
        ...registros.get(4)!,
        estado,
        fecha_finalizacion: new Date('2040-01-01'),
      });

      const siguiente = await servicio.cerrarCalificacion(3, calificacion);

      expect(siguiente.prospecto.asesor_asignado_id).toBe(20);
    },
  );

  it('serializa cierres concurrentes con ids descendentes y vuelve al primer asesor', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    const { servicio, queryRol, findMany, buscarTurno, registrarTurno } =
      escenario();

    const resultados = await Promise.all(
      [4, 3, 2, 1].map((id) => servicio.cerrarCalificacion(id, calificacion)),
    );

    expect(resultados.map(({ prospecto: p }) => p.asesor_asignado_id)).toEqual([
      10, 20, 30, 10,
    ]);
    expect(queryRol).toHaveBeenCalledTimes(4);
    expect(findMany).toHaveBeenCalledWith({
      where: { rol_id: 5, activo: true },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    expect(
      resultados.map(({ prospecto: p }) => p.fecha_finalizacion?.getTime()),
    ).toEqual([
      1_800_000_000_000, 1_800_000_000_000, 1_800_000_000_000,
      1_800_000_000_000,
    ]);
    expect(buscarTurno).toHaveBeenCalledWith({
      where: {
        accion: 'asignacion_por_turnos',
        entidad_afectada: 'prospectos',
      },
      orderBy: { id: 'desc' },
      select: { datos_despues: true },
    });
    expect(registrarTurno).toHaveBeenCalledTimes(4);
  });

  it('conserva la asignación existente y solo persiste una vez ante reintentos', async () => {
    const { servicio, registros, update, findMany, registrarTurno } =
      escenario();
    registros.set(1, { ...prospecto(1), asesor_asignado_id: 99 });

    const resultados = await Promise.all([
      servicio.cerrarCalificacion(1, calificacion),
      servicio.cerrarCalificacion(1, calificacion),
    ]);

    expect(resultados.map((r) => r.cerradoAhora)).toEqual([true, false]);
    expect(resultados[0].prospecto).toMatchObject({
      estado: 'asignado',
      asesor_asignado_id: 99,
    });
    expect(resultados[1].prospecto).toEqual(resultados[0].prospecto);
    expect(update).toHaveBeenCalledTimes(1);
    expect(findMany).not.toHaveBeenCalled();
    expect(registrarTurno).not.toHaveBeenCalled();
  });

  it('un reintento del mismo cierre no consume otro turno', async () => {
    const { servicio, registrarTurno } = escenario([{ id: 10 }, { id: 20 }]);

    const resultados = await Promise.all([
      servicio.cerrarCalificacion(4, calificacion),
      servicio.cerrarCalificacion(4, calificacion),
    ]);
    const siguiente = await servicio.cerrarCalificacion(3, calificacion);

    expect(resultados.map((r) => r.cerradoAhora)).toEqual([true, false]);
    expect(siguiente.prospecto.asesor_asignado_id).toBe(20);
    expect(registrarTurno).toHaveBeenCalledTimes(2);
  });

  it('deja calificado y sin asesor cuando no hay administradores activos', async () => {
    const { servicio, registrarTurno } = escenario([]);

    const resultado = await servicio.cerrarCalificacion(1, calificacion);

    expect(resultado.prospecto).toMatchObject({
      estado: 'calificado',
      asesor_asignado_id: null,
    });
    expect(registrarTurno).not.toHaveBeenCalled();
  });
});
