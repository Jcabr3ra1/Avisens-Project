import type { AnomaliasLote, CurvaCrecimiento } from '@features/predicciones/api/predicciones'
import { IcCheck } from '@shared/ui/icons/icons'
import { etiquetaSeveridad } from '../model/confianza'
import type { InfoEtapaDia } from '../model/etapasAlimentacion'
import { formatearPeso } from '../model/proyeccion'
import { lecturaDelDia } from '../model/reglaCiclo'

type Props = {
  datos: AnomaliasLote | null
  error: string
  cargando: boolean
  diaSeleccionado: number
  diaActual: number
  curva: CurvaCrecimiento | null
  etapaDia?: InfoEtapaDia | null
  onReintentar: () => void
}

function AlertasTempranas({
  datos,
  error,
  cargando,
  diaSeleccionado,
  diaActual,
  curva,
  etapaDia,
  onReintentar,
}: Props) {
  const lectura = lecturaDelDia(curva, diaSeleccionado)
  const suficiente = (curva?.modelo.puntos_usados ?? 0) >= 3
  const esHoy = diaSeleccionado === diaActual
  const esFuturo = diaSeleccionado > diaActual
  const referencia = curva?.referencias.genetica?.linea ?? null

  const alertasDelDia = datos?.anomalias.filter((a) => a.dia === diaSeleccionado) ?? []

  return (
    <section className="gdc-alertas gdc-dia-panel" aria-label={`Información y alertas del día ${diaSeleccionado}`}>
      <div className="gdc-dia-resumen">
        <div className="gdc-dia-resumen-titulo">
          <strong>Día {diaSeleccionado}</strong>
          {esHoy && <span className="gdc-lectura-sello">Hoy</span>}
          {esFuturo && <span className="gdc-lectura-sello gdc-lectura-sello--tenue">Estimado</span>}
          {etapaDia && (
            <span className="gdc-dia-etapa">
              <span className={`regla-etapa-punto regla-etapa-punto--${etapaDia.etapa}`} aria-hidden="true" />
              {etapaDia.nombreEtapa} · {etapaDia.alimento}
            </span>
          )}
        </div>

        {lectura && (
          <div className="gdc-dia-metricas">
            <span>
              {lectura.real !== null
                ? <>Pesaje real: <strong>{formatearPeso(lectura.real)}</strong></>
                : suficiente
                  ? <>Peso proyectado: <strong>{formatearPeso(lectura.proyectado)}</strong></>
                  : <>Pesaje real: <strong>Sin registro</strong></>}
            </span>
            {lectura.estandar !== null && (
              <span>
                {referencia ? `Curva ${referencia}` : 'Curva estándar'}: <strong>{formatearPeso(lectura.estandar)}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {cargando && (
        <p className="gdc-alertas-estado" role="status">Revisando alertas del día {diaSeleccionado}…</p>
      )}

      {!cargando && error && (
        <div className="guia-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onReintentar}>Reintentar</button>
        </div>
      )}

      {!cargando && !error && datos && (
        alertasDelDia.length === 0 ? (
          <p className="gdc-alertas-estado gdc-alertas-estado--limpio" role="status">
            <IcCheck size={16} aria-hidden="true" />
            Sin alertas registradas en el día {diaSeleccionado}.
          </p>
        ) : (
          <ul className="gdc-alertas-lista">
            {alertasDelDia.map((alerta) => (
              <li key={`${alerta.tipo}-${alerta.dia}`}>
                <div className={`gdc-alerta gdc-alerta--${alerta.severidad} gdc-alerta--fija`}>
                  <span className="gdc-alerta-etiqueta">{etiquetaSeveridad(alerta.severidad)}</span>
                  <span className="gdc-alerta-dia">Día {alerta.dia}</span>
                  <span className="gdc-alerta-mensaje">{alerta.mensaje}</span>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  )
}

export default AlertasTempranas
