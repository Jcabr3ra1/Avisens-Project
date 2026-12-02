import { useId } from 'react'
import type { Usuario } from '@shared/api'
import { asesoresPosibles, enlaceWhatsAppAsesor } from '../model/asesores'
import './DirectorioAsesores.css'

export function DirectorioAsesores({ asesores }: { asesores: Usuario[] }) {
  const tituloId = useId()
  const equipo = asesoresPosibles(asesores).sort((a, b) => a.id - b.id)

  return (
    <section className="directorio-asesores" aria-labelledby={tituloId}>
      <h2 id={tituloId}>Directorio de asesores</h2>
      <p>Lunes a sábado, 8:00–17:00 (hora de Colombia).</p>
      <p>Los prospectos que completan la calificación comercial se asignan por turnos al equipo activo.</p>
      {equipo.length === 0 ? (
        <p>No hay asesores activos.</p>
      ) : (
        <ul>
          {equipo.map((asesor) => {
            const enlace = enlaceWhatsAppAsesor(asesor.telefono)
            return (
              <li key={asesor.id}>
                <strong>{asesor.nombre_completo}</strong>
                {enlace ? (
                  <a href={enlace} aria-label={`WhatsApp de ${asesor.nombre_completo}`}>
                    WhatsApp
                  </a>
                ) : (
                  <span>WhatsApp no disponible</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
