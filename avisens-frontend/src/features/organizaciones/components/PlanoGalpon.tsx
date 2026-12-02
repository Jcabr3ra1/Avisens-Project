import { useId } from 'react'
import type { ZonaGalpon } from '@features/galpones/api/zonas'
import { calcularPlanoGalpon } from '../model/planoGalpon'
import './PlanoGalpon.css'

interface PlanoGalponProps {
  zonas: readonly ZonaGalpon[]
  ancho_metros: number | null
  largo_metros: number | null
}

export function PlanoGalpon({ zonas, ancho_metros, largo_metros }: PlanoGalponProps) {
  const idEscala = useId()
  const { ancho, largo, escalaReferencial, ubicadas, sinUbicacion } =
    calcularPlanoGalpon(zonas, ancho_metros, largo_metros)

  return (
    <section className="plano-galpon" aria-label="Plano del galpón">
      {ubicadas.length > 0 ? (
        <figure className="plano-galpon__figura">
          {escalaReferencial && <p id={idEscala}>Escala referencial</p>}
          <svg
            className="plano-galpon__svg"
            role="img"
            aria-label="Distribución de las zonas del galpón"
            aria-describedby={escalaReferencial ? idEscala : undefined}
            viewBox={`0 0 ${ancho} ${largo}`}
          >
            <title>Distribución de las zonas del galpón</title>
            <rect className="plano-galpon__fondo" width={ancho} height={largo} />
            {ubicadas.map(({ zona, x, y, ancho, alto, color }) => (
              <rect
                key={zona.id}
                className={zona.activa ? 'plano-galpon__zona' : 'plano-galpon__zona plano-galpon__zona--inactiva'}
                x={x}
                y={y}
                width={ancho}
                height={alto}
                fill={color ?? 'var(--border-strong)'}
                vectorEffect="non-scaling-stroke"
              >
                <title>{zona.nombre} ({zona.activa ? 'Activa' : 'Inactiva'})</title>
              </rect>
            ))}
          </svg>
          <figcaption>
            <ul className="plano-galpon__leyenda" aria-label="Zonas ubicadas">
              {ubicadas.map(({ zona, color }) => (
                <li key={zona.id}>
                  <span
                    aria-hidden="true"
                    className={zona.activa ? 'plano-galpon__muestra' : 'plano-galpon__muestra plano-galpon__muestra--inactiva'}
                    style={{ backgroundColor: color ?? 'var(--border-strong)' }}
                  />
                  {zona.nombre} ({zona.activa ? 'Activa' : 'Inactiva'})
                </li>
              ))}
            </ul>
          </figcaption>
        </figure>
      ) : (
        <p className="plano-galpon__vacio">
          No hay zonas ubicadas en el plano. Puedes asignar coordenadas al editar una zona.
        </p>
      )}

      {sinUbicacion.length > 0 && (
        <div className="plano-galpon__sin-ubicacion">
          <h3>Sin ubicación en el plano</h3>
          <ul>
            {sinUbicacion.map((zona) => (
              <li key={zona.id}>{zona.nombre} ({zona.activa ? 'Activa' : 'Inactiva'})</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
