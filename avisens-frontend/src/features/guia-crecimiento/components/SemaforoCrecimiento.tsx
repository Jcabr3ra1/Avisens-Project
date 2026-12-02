import type { EstadoSemaforoCrecimiento, SemaforoCrecimientoDia } from '../model/semaforoCrecimiento'

type LuzConfig = {
  estado: Exclude<EstadoSemaforoCrecimiento, 'sin_datos'>
  etiqueta: string
}

const LUCES: LuzConfig[] = [
  { estado: 'critico', etiqueta: 'Muy por debajo' },
  { estado: 'atencion', etiqueta: 'Por debajo' },
  { estado: 'en_previsto', etiqueta: 'En lo previsto' },
  { estado: 'encima', etiqueta: 'Por encima de lo previsto' },
]

type Props = {
  semaforo: SemaforoCrecimientoDia
}

function SemaforoCrecimiento({ semaforo }: Props) {
  return (
    <div
      className={`gdc-semaforo gdc-semaforo--${semaforo.estado}`}
      role="status"
      aria-live="polite"
      aria-label={`Semáforo día ${semaforo.dia}: ${semaforo.titulo}. ${semaforo.detalle}`}
    >
      <div className="gdc-semaforo-luces" aria-hidden="true">
        {LUCES.map((luz) => {
          const activa = semaforo.estado === luz.estado
          return (
            <span
              key={luz.estado}
              className={`gdc-semaforo-luz gdc-semaforo-luz--${luz.estado}${activa ? ' is-activa' : ''}`}
              title={luz.etiqueta}
            />
          )
        })}
      </div>

      <div className="gdc-semaforo-texto">
        <div className="gdc-semaforo-fila">
          <strong className="gdc-semaforo-titulo">{semaforo.titulo}</strong>
          <span className="gdc-semaforo-dia">
            {semaforo.esHoy ? `Hoy · Día ${semaforo.dia}` : `Día ${semaforo.dia}`}
          </span>
        </div>
        <span className="gdc-semaforo-detalle">{semaforo.detalle}</span>
      </div>
    </div>
  )
}

export default SemaforoCrecimiento
