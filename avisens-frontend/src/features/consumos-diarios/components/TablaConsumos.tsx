import type { PermisosRegistro } from '@shared/auth/permisos'
import {
  avesAlDia,
  indicadoresConsumo,
  relacionFueraDeRango,
  RELACION_AGUA_ALIMENTO_MAXIMA,
  RELACION_AGUA_ALIMENTO_MINIMA,
  type ConsumoDiario,
  type MuerteRegistrada,
} from '../model/consumoDiario'

type Props = {
  consumos: ConsumoDiario[]
  avesIniciales?: Map<number, number>
  mortalidad?: MuerteRegistrada[]
  permisos: PermisosRegistro
  onEditar: (consumo: ConsumoDiario) => void
  onEliminar: (consumo: ConsumoDiario) => void
}

function fechaLegible(fecha: string) {
  return new Date(`${fecha.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO')
}

const numero = (valor: number) => valor.toLocaleString('es-CO')

function TablaConsumos({ consumos, avesIniciales, mortalidad = [], permisos, onEditar, onEliminar }: Props) {
  const hayAcciones = permisos.editar || permisos.eliminar
  return (
    <div className="cd-scroll">
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Lote</th>
            <th>Alimento</th>
            <th>Consumo</th>
            <th>Agua</th>
            <th>Por ave</th>
            <th title="Litros de agua por kilo de alimento">Agua/alimento</th>
            <th>Registró</th>
            {hayAcciones && <th>Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {consumos.map((c) => {
            const aves = avesAlDia(c.lote_id, c.fecha, avesIniciales?.get(c.lote_id), mortalidad)
            const indicadores = indicadoresConsumo(c, aves)
            const porAve = [
              indicadores.alimentoGramosPorAve !== null && `${numero(indicadores.alimentoGramosPorAve)} g`,
              indicadores.aguaMililitrosPorAve !== null && `${numero(indicadores.aguaMililitrosPorAve)} ml`,
            ].filter(Boolean).join(' · ')
            const relacion = indicadores.relacionAguaAlimento
            const relacionRara = relacionFueraDeRango(relacion)
            return (
            <tr key={c.id}>
              <td>{fechaLegible(c.fecha)}</td>
              <td><b>{c.lote.codigo}</b></td>
              <td>{c.tipo_alimento?.nombre ?? 'Sin alimento'}</td>
              <td>{c.alimento_kg === null ? '—' : `${Number(c.alimento_kg).toLocaleString('es-CO')} kg`}</td>
              <td>
                {c.agua_litros === null ? '—' : `${Number(c.agua_litros).toLocaleString('es-CO')} L`}
                {c.alerta_agua_baja && <span className="cd-agua-baja">Agua baja</span>}
              </td>
              <td title={aves ? `${numero(aves)} aves vivas ese día` : undefined}>{porAve || '—'}</td>
              <td>
                {relacion === null ? '—' : (
                  <span
                    className={relacionRara ? 'cd-relacion cd-relacion--fuera' : 'cd-relacion'}
                    title={relacionRara
                      ? `Fuera del rango esperado (${numero(RELACION_AGUA_ALIMENTO_MINIMA)} a ${numero(RELACION_AGUA_ALIMENTO_MAXIMA)} L/kg): revisa bebederos o desperdicio`
                      : undefined}
                  >
                    {numero(relacion)} L/kg
                  </span>
                )}
              </td>
              <td>{c.usuario?.nombre_completo ?? '—'}</td>
              {hayAcciones && (
                <td>
                  <div>
                    {permisos.editar && (
                      <button type="button" onClick={() => onEditar(c)}>Editar</button>
                    )}
                    {permisos.eliminar && (
                      <button className="cd-borrar" type="button" onClick={() => onEliminar(c)}>Eliminar</button>
                    )}
                  </div>
                </td>
              )}
            </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default TablaConsumos
