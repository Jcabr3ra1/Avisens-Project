import Modal from '@shared/ui/Modal/Modal'
import { useEvolucionCaso } from '../hooks/useEvolucionCaso'
import type { EventoSanitario } from '../model/bitacora'
import './EvolucionCaso.css'

type Props = {
  caso: EventoSanitario
  onNuevoSeguimiento: () => void
  onCerrar: () => void
}

function fechaLegible(fecha: string) {
  return new Date(`${fecha.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// HU-57, escenario 2: evolución del caso sanitario, del registro inicial al
// último seguimiento, con las aves afectadas y su estado en cada paso.
function ModalEvolucionCaso({ caso, onNuevoSeguimiento, onCerrar }: Props) {
  const { pasos, cargando, error } = useEvolucionCaso(caso)
  const finalizado = caso.estado === 'finalizado'

  return (
    <Modal
      titulo={`Evolución del caso #${caso.id}`}
      subtitulo={`${caso.diagnostico || caso.producto || caso.tipo} · ${finalizado ? 'Finalizado' : 'Activo'}`}
      onCerrar={onCerrar}
      ancho="normal"
      acciones={
        <>
          <button type="button" className="adm-btn" onClick={onCerrar}>Cerrar</button>
          {!finalizado && (
            <button type="button" className="adm-btn adm-btn--primario" onClick={onNuevoSeguimiento}>
              + Registrar seguimiento
            </button>
          )}
        </>
      }
    >
      {cargando ? (
        <p role="status">Cargando evolución…</p>
      ) : error ? (
        <p role="alert" className="evo-error">{error}</p>
      ) : (
        <ol className="evo-linea">
          {pasos.map((paso) => (
            <li key={paso.id} className="evo-paso">
              <div className="evo-cab">
                <strong>{paso.etiqueta}</strong>
                <time>{fechaLegible(paso.fecha)}</time>
              </div>
              <p className="evo-estado">
                <span className="evo-chip">{paso.estado}</span>
                {paso.aves !== null && (
                  <span>{paso.aves.toLocaleString('es-CO')} {paso.aves === 1 ? 'ave afectada' : 'aves afectadas'}</span>
                )}
              </p>
              {paso.observaciones && <p className="evo-obs">{paso.observaciones}</p>}
            </li>
          ))}
          {pasos.length === 1 && (
            <li className="evo-paso evo-paso--vacio">Aún no hay seguimientos para este caso.</li>
          )}
          {finalizado && (
            <li className="evo-paso evo-paso--cierre">
              <div className="evo-cab">
                <strong>Caso finalizado</strong>
                {caso.fecha_cierre && <time>{fechaLegible(caso.fecha_cierre)}</time>}
              </div>
              {caso.observaciones_cierre && <p className="evo-obs">{caso.observaciones_cierre}</p>}
            </li>
          )}
        </ol>
      )}
    </Modal>
  )
}

export default ModalEvolucionCaso
