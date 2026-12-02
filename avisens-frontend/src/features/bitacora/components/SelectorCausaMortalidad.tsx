import { useState } from 'react'
import { CAUSAS_MORTALIDAD, opcionDeCausa, OTRA_CAUSA } from '../model/bitacora'

type Props = {
  valor: string
  onCambiar: (causa: string) => void
  // Clase del contenedor: la Bitácora y Mi jornada usan estilos distintos.
  className?: string
}

// HU-27, escenario 1: causa presuntiva de una lista, con «Otra causa» para
// escribirla cuando no está entre las opciones.
function SelectorCausaMortalidad({ valor, onCambiar, className = 'modal-campo' }: Props) {
  const [opcion, setOpcion] = useState(() => opcionDeCausa(valor))

  return (
    <>
      <label className={className}>
        <span>Causa probable <em>(Opcional)</em></span>
        <select
          value={opcion}
          onChange={(evento) => {
            const elegida = evento.target.value
            setOpcion(elegida)
            onCambiar(elegida === OTRA_CAUSA ? '' : elegida)
          }}
        >
          <option value="">Sin causa registrada</option>
          {CAUSAS_MORTALIDAD.map((causa) => (
            <option key={causa} value={causa}>{causa}</option>
          ))}
          <option value={OTRA_CAUSA}>{OTRA_CAUSA}</option>
        </select>
      </label>
      {opcion === OTRA_CAUSA && (
        <label className={className}>
          <span>¿Cuál fue la causa?</span>
          <input
            value={valor}
            maxLength={150}
            placeholder="Escribe la causa probable"
            onChange={(evento) => onCambiar(evento.target.value)}
          />
        </label>
      )}
    </>
  )
}

export default SelectorCausaMortalidad
