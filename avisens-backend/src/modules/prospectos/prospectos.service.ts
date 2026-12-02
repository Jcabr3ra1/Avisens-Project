import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstadoProspecto } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { paginate } from '../../common/pagination/paginate';
import { neutralizarFormulaCsv } from '../../common/security/formula-csv';
import { ROLES } from '../../common/auth/roles';
import {
  conReintentoUsername,
  prepararCredencialesIniciales,
} from '../../common/auth/credenciales-iniciales';
import type { Solicitante } from '../../common/auth/acceso';
import { UsuariosService } from '../usuarios/usuarios.service';
import { ConvertirProspectoDto } from './dto/convertir-prospecto.dto';
import { CerrarProspectoDto } from './dto/cerrar-prospecto.dto';
import { ListarProspectosDto } from './dto/listar-prospectos.dto';

const PROSPECTO_LISTA = {
  id: true,
  nombre: true,
  nombre_granja: true,
  telefono: true,
  municipio: true,
  canal_origen: true,
  puntaje_total: true,
  clasificacion: true,
  estado: true,
  asesor_asignado_id: true,
  fecha_inicio: true,
  fecha_finalizacion: true,
  ultima_actividad: true,
  departamento: true,
  numero_galpones: true,
  area_galpon_m2: true,
  rol_prospecto: true,
  accion_siguiente: true,
  fecha_callback: true,
  senal_caliente: true,
  resultado_cierre: true,
};

const ESTADOS_SIN_TERMINAR: EstadoProspecto[] = [
  'en_proceso',
  'abandonado',
  'cancelado',
  'sin_consentimiento',
];

@Injectable()
export class ProspectosService {
  constructor(
    private prisma: PrismaService,
    private usuarios: UsuariosService,
  ) {}

  private filtrosDeListado(dto: ListarProspectosDto): Prisma.ProspectoWhereInput {
    const { clasificacion, estado, incluir_todos_estados, sin_asignar, fecha_desde, fecha_hasta, puntaje_min, puntaje_max } = dto;
    if (fecha_desde && fecha_hasta && fecha_desde > fecha_hasta) {
      throw new BadRequestException('La fecha desde debe ser anterior o igual a la fecha hasta');
    }
    if (puntaje_min !== undefined && puntaje_max !== undefined && puntaje_min > puntaje_max) {
      throw new BadRequestException('El puntaje mínimo debe ser menor o igual al máximo');
    }
    return {
      ...(clasificacion ? { clasificacion } : {}),
      ...(estado ? { estado } : incluir_todos_estados ? {} : { estado: { notIn: ESTADOS_SIN_TERMINAR } }),
      ...(sin_asignar ? { asesor_asignado_id: null } : {}),
      ...(fecha_desde || fecha_hasta ? {
        fecha_inicio: {
          ...(fecha_desde ? { gte: new Date(`${fecha_desde}T00:00:00-05:00`) } : {}),
          ...(fecha_hasta ? { lt: new Date(new Date(`${fecha_hasta}T00:00:00-05:00`).getTime() + 86_400_000) } : {}),
        },
      } : {}),
      ...(puntaje_min !== undefined || puntaje_max !== undefined ? {
        // La bandeja presenta un puntaje aún no calculado como cero.
        OR: [
          { puntaje_total: {
            ...(puntaje_min !== undefined ? { gte: puntaje_min } : {}),
            ...(puntaje_max !== undefined ? { lte: puntaje_max } : {}),
          } },
          ...((puntaje_min ?? 0) === 0 ? [{ puntaje_total: null }] : []),
        ],
      } : {}),
    };
  }

  async listar(dto: ListarProspectosDto) {
    const { page, limit } = dto;
    const where = this.filtrosDeListado(dto);

    const [data, total] = await this.prisma.$transaction([
      this.prisma.prospecto.findMany({
        where,
        select: PROSPECTO_LISTA,
        orderBy: [{ puntaje_total: 'desc' }, { fecha_inicio: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.prospecto.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async obtener(id: number) {
    const prospecto = await this.prisma.prospecto.findUnique({
      where: { id },
      omit: { sesion_id: true },
      include: {
        respuestas: {
          orderBy: { id: 'asc' },
          select: {
            id: true,
            bloque: true,
            fecha_respuesta: true,
            codigo_pregunta: true,
            pregunta_texto: true,
            respuesta_texto: true,
            puntaje_obtenido: true,
          },
        },
        interacciones: {
          orderBy: { fecha_hora: 'desc' },
          take: 100,
          select: { id: true, tipo: true, mensaje: true, fecha_hora: true },
        },
        asesor: { select: { id: true, nombre_completo: true, email: true } },
      },
    });
    if (!prospecto) throw new NotFoundException('Prospecto no encontrado');

    // La pregunta guardada es el punto real del flujo: no inferimos pendientes
    // del catálogo completo, que contiene ramas que pueden haberse saltado.
    const codigo = prospecto.estado === 'abandonado'
      ? prospecto.ultima_pregunta
      : prospecto.estado === 'en_proceso' ? prospecto.pregunta_actual : null;
    const pregunta_pendiente = codigo && codigo !== 'FIN'
      ? await this.prisma.preguntaChatbot.findFirst({
          where: { codigo, activa: true },
          select: { codigo: true, bloque: true, texto: true },
        })
      : null;
    return { ...prospecto, pregunta_pendiente };
  }

  async reactivar(id: number) {
    const prospecto = await this.prisma.prospecto.findUnique({
      where: { id },
      select: { estado: true, ultima_pregunta: true },
    });
    if (!prospecto) throw new NotFoundException('Prospecto no encontrado');
    if (prospecto.estado !== 'abandonado') {
      throw new BadRequestException('Solo se puede reactivar un prospecto abandonado');
    }
    const codigo = prospecto.ultima_pregunta;
    const pregunta = codigo && codigo !== 'FIN'
      ? await this.prisma.preguntaChatbot.findFirst({ where: { codigo, activa: true }, select: { codigo: true } })
      : null;
    if (!pregunta) throw new BadRequestException('No hay una pregunta activa desde la que retomar el flujo');
    const actualizado = await this.prisma.prospecto.updateMany({
      where: { id, estado: 'abandonado', ultima_pregunta: codigo },
      data: { estado: 'en_proceso', pregunta_actual: codigo, fecha_finalizacion: null },
    });
    if (!actualizado.count) throw new ConflictException('El prospecto cambió; actualiza la ficha antes de reactivarlo');
    return this.obtener(id);
  }

  async eliminar(id: number, confirmacion: string) {
    if (confirmacion !== 'ELIMINAR') {
      throw new BadRequestException('Escribe ELIMINAR para confirmar.');
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const prospecto = await tx.prospecto.findUnique({
            where: { id },
            select: { id: true },
          });
          if (!prospecto)
            throw new NotFoundException('Prospecto no encontrado');

          // Las relaciones no tienen borrado en cascada. El cliente convertido
          // es independiente del prospecto: no se toca su usuario ni organización.
          await tx.cotizacionSensor.deleteMany({
            where: { cotizacion: { prospecto_id: id } },
          });
          await tx.cotizacion.deleteMany({ where: { prospecto_id: id } });
          await tx.respuestaChatbot.deleteMany({ where: { prospecto_id: id } });
          await tx.interaccionChatbot.deleteMany({
            where: { prospecto_id: id },
          });
          await tx.solicitudPqrs.deleteMany({ where: { prospecto_id: id } });
          await tx.prospecto.delete({ where: { id } });
          return { id, eliminado: true };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2003', 'P2014', 'P2034'].includes(error.code)
      ) {
        throw new ConflictException(
          'El prospecto cambió mientras se eliminaba. No se borró nada; actualiza la ficha e inténtalo de nuevo.',
        );
      }
      throw error;
    }
  }

  async asignar(id: number, asesorId: number) {
    const prospecto = await this.prisma.prospecto.findUnique({
      where: { id },
      select: { id: true, estado: true, clasificacion: true },
    });
    if (!prospecto) throw new NotFoundException('Prospecto no encontrado');

    if (prospecto.estado !== 'calificado' && prospecto.estado !== 'asignado') {
      throw new BadRequestException(
        'Solo se pueden asignar prospectos calificados o ya asignados',
      );
    }

    // Un prospecto es alguien que todavia NO es cliente, y quien lo atiende es
    // del equipo de Avisens. Un Propietario o un Operario SON clientes:
    // asignarles un prospecto pondria a un cliente a llevar las ventas de su
    // proveedor, y le daria visibilidad sobre prospectos que son competencia
    // suya. El `where` miraba solo que el usuario existiera y estuviera activo.
    const admin = await this.prisma.usuario.findFirst({
      where: { id: asesorId, activo: true },
      select: {
        id: true,
        nombre_completo: true,
        rol: { select: { nombre: true } },
      },
    });
    if (!admin) {
      throw new NotFoundException('El administrador no existe o esta inactivo');
    }
    if (admin.rol?.nombre !== ROLES.ADMINISTRADOR) {
      throw new BadRequestException(
        `${admin.nombre_completo} no es administrador: solo un administrador puede atender un prospecto`,
      );
    }

    // La conversión bloquea y cierra el prospecto dentro de una transacción.
    // Condicionar la escritura evita que una reasignación que leyó el estado
    // antes del cierre vuelva a abrirlo después.
    const actualizacion = await this.prisma.prospecto.updateMany({
      where: { id, estado: { in: ['calificado', 'asignado'] } },
      data: { asesor_asignado_id: asesorId, estado: 'asignado' },
    });
    if (actualizacion.count !== 1) {
      throw new ConflictException(
        'El prospecto cambió de estado y ya no se puede asignar',
      );
    }

    return {
      prospecto_id: id,
      asesor_asignado_id: asesorId,
      clasificacion: prospecto.clasificacion,
      admin: admin.nombre_completo,
      asesor: admin.nombre_completo,
      estado: 'asignado',
    };
  }

  async exportarCsv(dto: ListarProspectosDto) {
    const where = this.filtrosDeListado(dto);

    const filas = await this.prisma.prospecto.findMany({
      where,
      select: PROSPECTO_LISTA,
      orderBy: [{ puntaje_total: 'desc' }, { fecha_inicio: 'desc' }],
    });

    const encabezados = [
      'id',
      'nombre',
      'nombre_granja',
      'telefono',
      'municipio',
      'canal_origen',
      'puntaje_total',
      'clasificacion',
      'estado',
      'asesor_asignado_id',
      'fecha_inicio',
      'fecha_finalizacion',
    ];

    const escapar = (valor: unknown) => {
      if (valor == null) return '';
      // eslint-disable-next-line @typescript-eslint/no-base-to-string
      const texto = valor instanceof Date ? valor.toISOString() : String(valor);
      const seguro = typeof valor === 'string' ? neutralizarFormulaCsv(texto) : texto;
      return /[",\r\n;]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
    };

    // BOM inicial para que Excel respete los acentos al abrir el archivo.
    const lineas = [
      '\ufeff' + encabezados.join(','),
      ...filas.map((fila) =>
        encabezados
          .map((c) => escapar((fila as Record<string, unknown>)[c]))
          .join(','),
      ),
    ];

    return lineas.join('\n');
  }

  /**
   * Un prospecto que ya no esta en juego, con el porque.
   *
   * `cerrado` no distingue ganado de perdido, asi que el resultado va aparte.
   * Un "ganado" tiene que apuntar a un cliente: un prospecto ganado que no
   * corresponde a nadie es justo el agujero que esto viene a cerrar.
   */
  async cerrar(id: number, dto: CerrarProspectoDto) {
    const prospecto = await this.prisma.prospecto.findUnique({
      where: { id },
      select: { id: true, estado: true },
    });
    if (!prospecto) throw new NotFoundException('Prospecto no encontrado');
    if (prospecto.estado === 'cerrado') {
      throw new BadRequestException('Este prospecto ya esta cerrado');
    }

    if (dto.resultado === 'ganado') {
      if (!dto.usuario_id) {
        throw new BadRequestException(
          'Un prospecto ganado tiene que apuntar al cliente en que se convirtio: indica usuario_id, o usa la conversion para crearlo',
        );
      }
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: dto.usuario_id },
        select: { id: true },
      });
      if (!usuario) throw new NotFoundException('Usuario no encontrado');
    }

    return this.prisma.prospecto.update({
      where: { id },
      data: {
        estado: 'cerrado',
        resultado_cierre: dto.resultado,
        motivo_cierre: dto.motivo,
        usuario_convertido_id: dto.usuario_id,
        fecha_finalizacion: new Date(),
      },
      select: {
        id: true,
        estado: true,
        resultado_cierre: true,
        motivo_cierre: true,
        usuario_convertido_id: true,
      },
    });
  }

  /**
   * Volver cliente a un prospecto, en una sola transaccion.
   *
   * Encadenar "crear usuario" y "cerrar prospecto" desde el navegador deja un
   * hueco: si la primera funciona y la segunda falla, queda un cliente creado y
   * un prospecto abierto, nadie sabe que ya se convirtio, y alguien puede
   * convertirlo otra vez. Aqui o pasan las tres cosas o no pasa ninguna.
   *
   * El alta del usuario la hace `UsuariosService` con el mismo `tx`, para que
   * un cliente creado desde el CRM siga las mismas reglas que uno creado desde
   * Personas.
   */
  async convertir(
    id: number,
    dto: ConvertirProspectoDto,
    solicitante: Solicitante,
  ) {
    const prospecto = await this.prisma.prospecto.findUnique({
      where: { id },
      select: { id: true, estado: true, nombre: true },
    });
    if (!prospecto) throw new NotFoundException('Prospecto no encontrado');
    if (prospecto.estado === 'cerrado') {
      throw new BadRequestException('Este prospecto ya esta cerrado');
    }

    const rolPropietario = await this.prisma.rol.findUnique({
      where: { nombre: ROLES.PROPIETARIO },
      select: { id: true },
    });
    if (!rolPropietario) {
      throw new NotFoundException('Rol Propietario no encontrado');
    }

    // Fuera de la transaccion: cuesta unos 100 ms y no toca la base.
    const credenciales = await prepararCredencialesIniciales();

    return conReintentoUsername(() =>
      this.prisma.$transaction(async (tx) => {
        // Otra conversión pudo cerrar el prospecto después de la lectura
        // inicial. El bloqueo se conserva hasta confirmar o revertir el alta.
        const [bloqueado] = await tx.$queryRaw<Array<{ estado: EstadoProspecto }>>`
          SELECT estado FROM prospectos WHERE id = ${id} FOR UPDATE
        `;
        if (!bloqueado) throw new NotFoundException('Prospecto no encontrado');
        if (bloqueado.estado === 'cerrado') {
          throw new BadRequestException('Este prospecto ya esta cerrado');
        }

        const { credenciales_iniciales, ...usuario } =
          await this.usuarios.altaDeUsuario(
            tx,
            {
              nombre_completo: dto.nombre_completo,
              cedula: dto.cedula,
              email: dto.email,
              telefono: dto.telefono,
              rol_id: rolPropietario.id,
              organizacion_nombre: dto.organizacion_nombre,
              organizacion_nit: dto.organizacion_nit,
              organizacion_plan: dto.organizacion_plan,
            },
            solicitante,
            credenciales,
          );

        // La granja va DESPUES del usuario y con el `organizacion_id` de ese
        // mismo usuario: la llave foranea es compuesta —(propietario_id,
        // organizacion_id) contra Usuario(id, organizacion_id)— y con cualquier
        // otra organizacion revienta.
        //
        // No se le pone `area_total_m2`: el cuestionario recogia el area de UN
        // galpon, no la de la granja, y desde el recorte ya ni eso.
        await tx.granja.create({
          data: {
            propietario_id: usuario.id,
            organizacion_id: usuario.organizacion_id!,
            nombre: dto.granja_nombre,
            municipio: dto.granja_municipio,
          },
        });

        const cerrado = await tx.prospecto.update({
          where: { id },
          data: {
            estado: 'cerrado',
            resultado_cierre: 'ganado',
            usuario_convertido_id: usuario.id,
            fecha_finalizacion: new Date(),
          },
          select: { id: true, estado: true, resultado_cierre: true },
        });

        return { prospecto: cerrado, usuario, credenciales_iniciales };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }),
    );
  }
}
