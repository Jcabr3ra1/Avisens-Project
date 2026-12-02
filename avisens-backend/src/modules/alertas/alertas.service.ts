// alertas.service.ts
import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AlertasEscalamientoService } from './alertas-escalamiento.service';
import { PushService } from '../notificaciones/push.service';
import { CreateAlertasDto } from './dto/create-alertas.dto';
import { UpdateAlertasDto } from './dto/update-alertas.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { paginate } from '../../common/pagination/paginate';
import { ROLES } from '../../common/auth/roles';
import type { Solicitante } from '../../common/auth/acceso';
import {
  filtroAlertas,
  verificarAccesoGalpon,
  verificarAccesoLote,
  verificarAccesoSensor,
} from '../../common/auth/alcance';
import { diaDeVida, semanaDeVida } from '../../common/fechas/dias-de-vida';
import {
  CRITICIDADES_GRAVES,
  Criticidad,
  criticidadValida,
  unNivelPorDebajo,
} from '../../common/criticidad/criticidad';

/**
 * Hasta donde se considera que la lectura solo roza la banda.
 *
 * Es una fraccion del ancho del umbral: 15 % de 3 °C son 45 centesimas, y de
 * 20 puntos de humedad son 3. Rozar baja un nivel; pasarse de ahi deja la
 * criticidad que declaro el umbral.
 */
const MARGEN_ROCE = 0.15;

/** Tipo de la alerta que avisa que un sensor activo dejó de enviar datos. */
export const TIPO_ALERTA_SENSOR_SIN_DATOS = 'sensor_sin_datos';

const ALERTA_SELECT = {
  id: true,
  galpon_id: true,
  lote_id: true,
  sensor_id: true,
  tipo: true,
  origen: true,
  criticidad: true,
  valor_detectado: true,
  valor_umbral: true,
  mensaje: true,
  estado: true,
  responsable_id: true,
  escalado_a_id: true,
  accion_correctiva: true,
  fecha_creacion: true,
  fecha_aceptacion: true,
  fecha_cierre: true,
  galpon: {
    select: {
      id: true,
      nombre: true,
      codigo: true,
      granja: {
        select: {
          id: true,
          nombre: true,
          propietario_id: true,
        },
      },
    },
  },
  lote: {
    select: {
      id: true,
      codigo: true,
      estado: true,
    },
  },
  sensor: {
    select: {
      id: true,
      codigo: true,
      tipo: true,
    },
  },
  responsable: {
    select: {
      id: true,
      nombre_completo: true,
      email: true,
    },
  },
  escalado_a: {
    select: {
      id: true,
      nombre_completo: true,
      email: true,
    },
  },
} as const;

@Injectable()
export class AlertasService {
  constructor(
    private prisma: PrismaService,
    @Optional() private push?: PushService,
    @Optional() private escalamientoService?: AlertasEscalamientoService,
  ) {}

  async evaluarLectura(sensorId: number, valor: number, fecha = new Date()) {
    const sensor = await this.prisma.sensor.findUnique({
      where: { id: sensorId },
      select: {
        id: true,
        tipo: true,
        galpon_id: true,
        galpon: {
          select: {
            nombre: true,
            granja: { select: { propietario_id: true } },
            lotes: {
              where: { estado: 'activo' },
              select: { id: true, fecha_ingreso: true },
              orderBy: { fecha_ingreso: 'desc' },
              take: 1,
            },
          },
        },
      },
    });
    if (!sensor) return null;

    const variable = this.normalizarVariable(sensor.tipo);
    if (!variable) return null;

    const loteActivo = sensor.galpon.lotes[0] ?? null;
    // Misma cuenta que en indicadores: días de calendario de la granja, con
    // el ingreso como día 1. Dividir milisegundos entre siete días arrastraba
    // el desfase horario hasta el umbral ambiental que se elige.
    const semanaVida = loteActivo
      ? semanaDeVida(diaDeVida(loteActivo.fecha_ingreso, fecha))
      : 0;
    // El umbral de la semana del lote o, si esa semana no tiene, el de la
    // última semana configurada antes de ella. La configuración cubre el
    // ciclo de la semana 0 a la 6; un lote que sigue en el galpón después
    // (semana 7 en adelante) no encontraba umbral y ninguna lectura se
    // comparaba: el galpón podía pasar de 24 °C sin una sola alerta. Se usa
    // el rango que el propietario ya configuró, sin inventar valores.
    const umbral = await this.prisma.umbralAmbiental.findFirst({
      where: {
        galpon_id: sensor.galpon_id,
        variable,
        semana_vida: { lte: semanaVida },
        vigente: true,
      },
      orderBy: { semana_vida: 'desc' },
      select: {
        valor_minimo: true,
        valor_maximo: true,
        criticidad: true,
      },
    });
    if (!umbral || this.estaEnRango(valor, umbral.valor_minimo, umbral.valor_maximo)) {
      return null;
    }

    // Llegó una lectura fuera de rango: si el sensor estaba marcado como "sin
    // datos", esa alerta ya no aplica. La base permite una sola alerta
    // automática activa por sensor (alertas_una_automatica_activa_por_sensor),
    // así que se cierra antes de abrir o actualizar la de rango.
    await this.prisma.alerta.updateMany({
      where: {
        sensor_id: sensor.id,
        tipo: TIPO_ALERTA_SENSOR_SIN_DATOS,
        origen: 'automatica',
        estado: { in: ['abierta', 'en_proceso'] },
      },
      data: {
        estado: 'cerrada',
        fecha_cierre: new Date(),
        accion_correctiva: 'El sensor volvió a reportar.',
      },
    });

    const existente = await this.prisma.alerta.findFirst({
      where: {
        sensor_id: sensor.id,
        tipo: sensor.tipo,
        origen: 'automatica',
        estado: { in: ['abierta', 'en_proceso'] },
      },
      select: { id: true },
    });
    if (existente) {
      return this.prisma.alerta.update({
        where: { id: existente.id },
        data: { valor_detectado: valor },
        select: ALERTA_SELECT,
      });
    }

    const criticidad = this.calcularCriticidad(
      valor,
      umbral.valor_minimo,
      umbral.valor_maximo,
      umbral.criticidad,
    );
    const alerta = await this.prisma.alerta.create({
      data: {
        galpon_id: sensor.galpon_id,
        lote_id: loteActivo?.id,
        sensor_id: sensor.id,
        tipo: sensor.tipo,
        origen: 'automatica',
        criticidad,
        valor_detectado: valor,
        valor_umbral:
          valor > umbral.valor_maximo
            ? umbral.valor_maximo
            : umbral.valor_minimo,
        mensaje: `${sensor.tipo} fuera del rango seguro en ${sensor.galpon.nombre}.`,
      },
      select: ALERTA_SELECT,
    });
    await this.notificarNuevaAlerta(
      alerta.id,
      sensor.galpon.granja.propietario_id,
      sensor.galpon_id,
      alerta.mensaje ?? 'Hay una alerta por revisar.',
      criticidad,
    );
    return alerta;
  }

  private normalizarVariable(tipo: string) {
    const valor = tipo.toLowerCase();
    if (valor.includes('temp')) return 'temperatura';
    if (valor.includes('hum')) return 'humedad';
    if (valor.includes('luz') || valor.includes('lum')) return 'luminosidad';
    return null;
  }

  private estaEnRango(valor: number, minimo: number, maximo: number) {
    return valor >= minimo && valor <= maximo;
  }

  /**
   * Lo grave que es esta lectura: lo dice el umbral, lo matiza el desvio.
   *
   * Quien configura el umbral ya declaro lo que le importa esa variable esa
   * semana —el frio en la cria no pesa lo mismo que en engorde—, y eso se
   * guardaba sin que nada lo mirara: la criticidad salia solo de cuanto se
   * habia desviado la lectura. Un umbral marcado 'alta' producia alertas
   * 'media' y nadie entendia por que.
   *
   * El desvio sigue contando, pero como matiz: rozar la banda baja un nivel,
   * irse lejos deja la criticidad que el umbral declaro.
   *
   * El ancho es el de la banda. Antes se tomaba `max(maximo - minimo, maximo)`,
   * que para una banda de 21-24 °C daba 24 en vez de 3: el corte para que algo
   * fuera grave quedaba en 3,6 °C de desvio, una barbaridad en temperatura.
   */
  private calcularCriticidad(
    valor: number,
    minimo: number,
    maximo: number,
    criticidadUmbral?: string | null,
  ): Criticidad {
    const declarada = criticidadValida(criticidadUmbral);
    const ancho = Math.max(maximo - minimo, 1);
    const distancia = valor > maximo ? valor - maximo : minimo - valor;
    return distancia <= ancho * MARGEN_ROCE
      ? unNivelPorDebajo(declarada)
      : declarada;
  }

  // Alerta de la cámara del galpón: pollos que llevan mucho tiempo sin
  // moverse. Como las de sensores, no se duplica: mientras haya una abierta
  // del mismo tipo en el galpón, solo se actualiza cuántos son.
  async registrarAlertaVision(
    galponId: number,
    loteId: number | null,
    posiblesMuertos: number,
    minutosUmbral: number,
  ) {
    const tipo = 'vision_pollo_inmovil';
    const existente = await this.prisma.alerta.findFirst({
      where: {
        galpon_id: galponId,
        tipo,
        origen: 'automatica',
        estado: { in: ['abierta', 'en_proceso'] },
      },
      select: { id: true },
    });
    if (existente) {
      return this.prisma.alerta.update({
        where: { id: existente.id },
        data: { valor_detectado: posiblesMuertos },
        select: ALERTA_SELECT,
      });
    }

    const galpon = await this.prisma.galpon.findUnique({
      where: { id: galponId },
      select: { nombre: true, granja: { select: { propietario_id: true } } },
    });
    if (!galpon) return null;
    const mensaje =
      `La cámara de ${galpon.nombre} ve ${posiblesMuertos} pollo(s) sin moverse ` +
      `hace más de ${minutosUmbral} min. Revisar: puede ser un pollo muerto o enfermo.`;
    const alerta = await this.prisma.alerta.create({
      data: {
        galpon_id: galponId,
        lote_id: loteId,
        tipo,
        origen: 'automatica',
        criticidad: 'alta',
        valor_detectado: posiblesMuertos,
        valor_umbral: minutosUmbral,
        mensaje,
      },
      select: ALERTA_SELECT,
    });
    await this.notificarNuevaAlerta(
      alerta.id,
      galpon.granja.propietario_id,
      galponId,
      mensaje,
      'alta',
    );
    return alerta;
  }

  /**
   * Abre una alerta por cada sensor activo que lleva más de `umbralSegundos`
   * sin una medición nueva y la cierra sola cuando vuelve a reportar o deja de
   * estar activo. No cuenta los relés ni los sensores que nunca han medido
   * (pueden estar recién registrados).
   */
  async revisarSensoresSinDatos(umbralSegundos: number, ahora = new Date()) {
    const sensores = await this.prisma.sensor.findMany({
      where: {
        estado: 'activo',
        dispositivo: { activo: true, retirado_en: null },
        galpon: { activo: true },
        OR: [{ canal: null }, { NOT: { canal: { startsWith: 'rele:' } } }],
      },
      select: {
        id: true,
        tipo: true,
        canal: true,
        galpon_id: true,
        galpon: {
          select: {
            nombre: true,
            granja: { select: { propietario_id: true } },
          },
        },
      },
    });

    const ultimaPorSensor = new Map<number, Date>();
    if (sensores.length > 0) {
      const filas = await this.prisma.$queryRaw<
        Array<{ sensor_id: number; fecha_hora: Date | null }>
      >(Prisma.sql`
        SELECT s.sensor_id, u.fecha_hora
          FROM unnest(ARRAY[${Prisma.join(sensores.map((s) => s.id))}]::int[]) AS s(sensor_id)
          LEFT JOIN LATERAL (
                 SELECT m.fecha_hora
                   FROM mediciones m
                  WHERE m.sensor_id = s.sensor_id
                  ORDER BY m.fecha_hora DESC, m.id DESC
                  LIMIT 1
               ) u ON true
      `);
      for (const fila of filas) {
        if (fila.fecha_hora) {
          ultimaPorSensor.set(fila.sensor_id, fila.fecha_hora);
        }
      }
    }

    const conDatos: number[] = [];
    let sinDatos = 0;
    for (const sensor of sensores) {
      const ultima = ultimaPorSensor.get(sensor.id);
      if (!ultima) continue;
      const segundos = Math.floor((ahora.getTime() - ultima.getTime()) / 1000);
      if (segundos <= umbralSegundos) {
        conDatos.push(sensor.id);
        continue;
      }
      await this.registrarSensorSinDatos(sensor, segundos, umbralSegundos);
      sinDatos += 1;
    }

    const cerradas = await this.prisma.alerta.updateMany({
      where: {
        tipo: TIPO_ALERTA_SENSOR_SIN_DATOS,
        origen: 'automatica',
        estado: { in: ['abierta', 'en_proceso'] },
        OR: [
          { sensor_id: { in: conDatos } },
          { sensor: { estado: { not: 'activo' } } },
        ],
      },
      data: {
        estado: 'cerrada',
        fecha_cierre: ahora,
        accion_correctiva: 'El sensor volvió a reportar o dejó de estar activo.',
      },
    });

    return {
      revisados: sensores.length,
      sin_datos: sinDatos,
      cerradas: cerradas.count,
    };
  }

  private async registrarSensorSinDatos(
    sensor: {
      id: number;
      tipo: string;
      canal: string | null;
      galpon_id: number;
      galpon: { nombre: string; granja: { propietario_id: number } };
    },
    segundos: number,
    umbralSegundos: number,
  ) {
    const existente = await this.prisma.alerta.findFirst({
      where: {
        sensor_id: sensor.id,
        tipo: TIPO_ALERTA_SENSOR_SIN_DATOS,
        origen: 'automatica',
        estado: { in: ['abierta', 'en_proceso'] },
      },
      select: { id: true },
    });
    if (existente) {
      await this.prisma.alerta.update({
        where: { id: existente.id },
        data: { valor_detectado: segundos },
      });
      return;
    }

    const lote = await this.prisma.lote.findFirst({
      where: { galpon_id: sensor.galpon_id, estado: 'activo' },
      orderBy: { fecha_ingreso: 'desc' },
      select: { id: true },
    });
    const conexion = sensor.canal ? ` (${sensor.canal})` : '';
    const hace =
      segundos < 120 ? `${segundos} s` : `${Math.floor(segundos / 60)} min`;
    const mensaje =
      `El sensor de ${sensor.tipo}${conexion} de ${sensor.galpon.nombre} ` +
      `no envía datos desde hace ${hace}. Revisa el sensor, su cable o el ESP32.`;
    try {
      const alerta = await this.prisma.alerta.create({
        data: {
          galpon_id: sensor.galpon_id,
          lote_id: lote?.id,
          sensor_id: sensor.id,
          tipo: TIPO_ALERTA_SENSOR_SIN_DATOS,
          origen: 'automatica',
          criticidad: 'media',
          valor_detectado: segundos,
          valor_umbral: umbralSegundos,
          mensaje,
        },
        select: ALERTA_SELECT,
      });
      await this.notificarNuevaAlerta(
        alerta.id,
        sensor.galpon.granja.propietario_id,
        sensor.galpon_id,
        mensaje,
        'media',
      );
    } catch (error) {
      // La base permite una sola alerta automática activa por sensor
      // (alertas_una_automatica_activa_por_sensor). Si el sensor ya tiene una
      // de rango abierta, esa alerta ya avisa del problema: no se duplica y la
      // revisión de los demás sensores sigue.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return;
      }
      throw error;
    }
  }

  private async notificarNuevaAlerta(
    alertaId: number,
    propietarioId: number,
    galponId: number,
    mensaje: string,
    criticidad: string,
  ) {
    const asignaciones = await this.prisma.usuarioGalpon.findMany({
      where: {
        galpon_id: galponId,
        activa: true,
        usuario: { activo: true, rol: { nombre: ROLES.OPERARIO } },
      },
      select: { usuario_id: true },
    });
    const destinatarios = new Set([
      propietarioId,
      ...asignaciones.map(({ usuario_id }) => usuario_id),
    ]);
    const titulo =
      criticidad === 'alta' ? 'Alerta crítica' : 'Alerta por revisar';
    await this.prisma.notificacion.createMany({
      data: [...destinatarios].map((usuario_id) => ({
        usuario_id,
        tipo: 'alerta',
        titulo,
        mensaje,
        referencia_tipo: 'alerta',
        referencia_id: alertaId,
      })),
    });

    if (this.push) {
      void this.push
        .enviarAUsuarios([...destinatarios], {
          titulo,
          mensaje,
          tipo: 'alerta',
          referencia_tipo: 'alerta',
          referencia_id: alertaId,
        })
        .catch(() => undefined);
    }
  }

  // ============================================================
  // VALIDACIONES PRIVADAS
  // ============================================================

  private async validarGalpon(galponId: number, solicitante: Solicitante) {
    const galpon = await this.prisma.galpon.findUnique({
      where: { id: galponId },
      include: { granja: true },
    });

    if (!galpon) {
      throw new NotFoundException('Galpón no encontrado');
    }

    await verificarAccesoGalpon(
      this.prisma,
      galponId,
      solicitante,
      'Solo puedes gestionar alertas de tus propias granjas',
      galpon.granja.propietario_id,
    );

    return galpon;
  }

  private async validarLote(loteId: number, solicitante: Solicitante) {
    const lote = await this.prisma.lote.findUnique({
      where: { id: loteId },
      include: {
        galpon: {
          include: { granja: true },
        },
      },
    });

    if (!lote) {
      throw new NotFoundException('Lote no encontrado');
    }

    await verificarAccesoLote(
      this.prisma,
      loteId,
      solicitante,
      'Solo puedes gestionar alertas de tus propias granjas',
      lote.galpon.granja.propietario_id,
    );

    return lote;
  }

  private async validarSensor(sensorId: number, solicitante: Solicitante) {
    const sensor = await this.prisma.sensor.findUnique({
      where: { id: sensorId },
      include: {
        galpon: {
          include: { granja: true },
        },
      },
    });

    if (!sensor) {
      throw new NotFoundException('Sensor no encontrado');
    }

    await verificarAccesoSensor(
      this.prisma,
      sensorId,
      solicitante,
      'Solo puedes gestionar alertas de tus propias granjas',
      sensor.galpon.granja.propietario_id,
    );

    return sensor;
  }

  private async validarUsuario(userId: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: { id: true, nombre_completo: true, email: true },
    });

    if (!usuario) {
      throw new NotFoundException(`Usuario con ID ${userId} no encontrado`);
    }

    return usuario;
  }

  async crear(dto: CreateAlertasDto, solicitante: Solicitante) {
    await this.validarGalpon(dto.galpon_id, solicitante);

    if (dto.lote_id) {
      await this.validarLote(dto.lote_id, solicitante);
    }

    if (dto.sensor_id) {
      await this.validarSensor(dto.sensor_id, solicitante);
    }

    return this.prisma.alerta.create({
      data: {
        galpon_id: dto.galpon_id,
        lote_id: dto.lote_id,
        sensor_id: dto.sensor_id,
        tipo: dto.tipo,
        origen: 'manual',
        criticidad: dto.criticidad,
        valor_detectado: dto.valor_detectado,
        valor_umbral: dto.valor_umbral,
        mensaje: dto.mensaje,
      },
      select: ALERTA_SELECT,
    });
  }

  async listar(solicitante: Solicitante, { page, limit }: PaginationQueryDto) {
    const where = filtroAlertas(solicitante) ?? {};

    const [data, total] = await this.prisma.$transaction([
      this.prisma.alerta.findMany({
        where,
        select: ALERTA_SELECT,
        orderBy: { fecha_creacion: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.alerta.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async obtener(id: number, solicitante: Solicitante) {
    const alerta = await this.prisma.alerta.findUnique({
      where: { id },
      select: ALERTA_SELECT,
    });

    if (!alerta) {
      throw new NotFoundException('Alerta no encontrada');
    }

    await verificarAccesoGalpon(
      this.prisma,
      alerta.galpon_id,
      solicitante,
      'No tienes acceso a esta alerta',
      alerta.galpon.granja.propietario_id,
    );

    return alerta;
  }

  /**
   * ACTUALIZAR ALERTA - CORREGIDO
   */
  async actualizar(
    id: number,
    dto: UpdateAlertasDto,
    solicitante: Solicitante,
  ) {
    // Verificar que existe y el usuario tiene acceso
    await this.obtener(id, solicitante);

    const data: Prisma.AlertaUncheckedUpdateInput = {};

    // Validar y asignar responsable_id
    if (dto.responsable_id !== undefined) {
      if (dto.responsable_id === null) {
        // Permitir desasignar responsable
        data.responsable_id = null;
      } else {
        // Validar que el usuario existe
        await this.validarUsuario(dto.responsable_id);
        data.responsable_id = dto.responsable_id;
      }
    }

    // Validar y asignar escalado_a_id
    if (dto.escalado_a_id !== undefined) {
      if (dto.escalado_a_id === null) {
        // Permitir desasignar escalado
        data.escalado_a_id = null;
      } else {
        // Validar que el usuario existe
        await this.validarUsuario(dto.escalado_a_id);
        data.escalado_a_id = dto.escalado_a_id;
      }
    }

    // Asignar otros campos
    if (dto.estado !== undefined) {
      data.estado = dto.estado;
    }

    if (dto.accion_correctiva !== undefined) {
      data.accion_correctiva = dto.accion_correctiva;
    }

    if (dto.fecha_aceptacion !== undefined) {
      data.fecha_aceptacion = dto.fecha_aceptacion
        ? new Date(dto.fecha_aceptacion)
        : null;
    }

    if (dto.fecha_cierre !== undefined) {
      data.fecha_cierre = dto.fecha_cierre ? new Date(dto.fecha_cierre) : null;
    }

    // Si no hay datos para actualizar, retornar la alerta existente
    if (Object.keys(data).length === 0) {
      return this.obtener(id, solicitante);
    }

    return this.prisma.alerta.update({
      where: { id },
      data,
      select: ALERTA_SELECT,
    });
  }

  async aceptar(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);

    return this.prisma.alerta.update({
      where: { id },
      data: {
        estado: 'en_proceso',
        responsable_id: solicitante.id,
        fecha_aceptacion: new Date(),
      },
      select: ALERTA_SELECT,
    });
  }

  async cerrar(
    id: number,
    dto: { accion_correctiva: string },
    solicitante: Solicitante,
  ) {
    await this.obtener(id, solicitante);

    return this.prisma.alerta.update({
      where: { id },
      data: {
        estado: 'cerrada',
        accion_correctiva: dto.accion_correctiva,
        fecha_cierre: new Date(),
      },
      select: ALERTA_SELECT,
    });
  }

  async escalar(id: number, escalado_a_id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);

    // Validar que el usuario a escalar existe
    await this.validarUsuario(escalado_a_id);

    const actualizada = await this.prisma.alerta.update({
      where: { id },
      data: {
        escalado_a_id,
        estado: 'en_proceso',
      },
      select: ALERTA_SELECT,
    });

    await this.escalamientoService?.registrarEscalamientoManual(
      actualizada,
      solicitante,
    );

    return actualizada;
  }

  async eliminar(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);

    await this.prisma.alerta.delete({ where: { id } });
    return { id, eliminado: true };
  }

  async obtenerEstadisticas(solicitante: Solicitante) {
    const where = filtroAlertas(solicitante) ?? {};

    const [total, abiertas, enProceso, cerradas, criticas] = await Promise.all([
      this.prisma.alerta.count({ where }),
      this.prisma.alerta.count({ where: { ...where, estado: 'abierta' } }),
      this.prisma.alerta.count({ where: { ...where, estado: 'en_proceso' } }),
      this.prisma.alerta.count({ where: { ...where, estado: 'cerrada' } }),
      // Contaba 'critica', un valor que ningún camino automático escribe:
      // el tablero decía cero mientras había lecturas muy fuera de rango sin
      // atender. Ahora cuenta el nivel más alto que el sistema sí alcanza.
      this.prisma.alerta.count({
        where: { ...where, criticidad: { in: [...CRITICIDADES_GRAVES] } },
      }),
    ]);

    return {
      total,
      abiertas,
      en_proceso: enProceso,
      cerradas,
      criticas,
      tasa_resolucion: total > 0 ? (cerradas / total) * 100 : 0,
    };
  }

  async obtenerPorGalpon(
    galponId: number,
    solicitante: Solicitante,
    paginacion: PaginationQueryDto,
  ) {
    const { page, limit } = paginacion;

    await this.validarGalpon(galponId, solicitante);

    const where = { galpon_id: galponId };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.alerta.findMany({
        where,
        select: ALERTA_SELECT,
        orderBy: { fecha_creacion: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.alerta.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async obtenerPorLote(
    loteId: number,
    solicitante: Solicitante,
    paginacion: PaginationQueryDto,
  ) {
    const { page, limit } = paginacion;

    await this.validarLote(loteId, solicitante);

    const where = { lote_id: loteId };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.alerta.findMany({
        where,
        select: ALERTA_SELECT,
        orderBy: { fecha_creacion: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.alerta.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }
}
