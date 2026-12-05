import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three'

export type ClaveIconoSensor = 'temperatura' | 'humedad' | 'agua' | 'aire' | 'luz' | 'peso' | 'generico'

export function claveIconoSensor(tipo: string): ClaveIconoSensor {
  const t = tipo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (t.includes('temp')) return 'temperatura'
  if (t.includes('hum')) return 'humedad'
  if (t.includes('agua') || t.includes('nivel')) return 'agua'
  if (t.includes('aire') || t.includes('co2') || t.includes('gas') || t.includes('amoniaco')) return 'aire'
  if (t.includes('lum') || t.includes('luz')) return 'luz'
  if (t.includes('peso')) return 'peso'
  return 'generico'
}

type Pieza = { geometria: BufferGeometry; y: number; x?: number; rotX?: number }

const esfera = (radio: number) => new SphereGeometry(radio, 16, 12)

function piezasDe(clave: ClaveIconoSensor): Pieza[] {
  switch (clave) {
    case 'temperatura':
      return [
        { geometria: esfera(0.18), y: -0.17 },
        { geometria: new CylinderGeometry(0.075, 0.075, 0.55, 12), y: 0.08 },
        { geometria: esfera(0.075), y: 0.355 },
      ]
    case 'humedad':
      return [
        { geometria: esfera(0.22), y: -0.13 },
        { geometria: new ConeGeometry(0.19, 0.4, 16), y: 0.2 },
      ]
    case 'agua':
      return [
        { geometria: new CylinderGeometry(0.26, 0.26, 0.62, 20), y: 0 },
        { geometria: new TorusGeometry(0.27, 0.045, 8, 24), y: 0.05, rotX: Math.PI / 2 },
      ]
    case 'aire':
      return [
        { geometria: esfera(0.19), x: -0.17, y: -0.15 },
        { geometria: esfera(0.19), x: 0.17, y: -0.15 },
        { geometria: esfera(0.23), y: 0.02 },
      ]
    case 'luz':
      return [
        { geometria: esfera(0.25), y: 0.1 },
        { geometria: new CylinderGeometry(0.11, 0.11, 0.16, 12), y: -0.2 },
        { geometria: new CylinderGeometry(0.08, 0.08, 0.07, 12), y: -0.315 },
      ]
    case 'peso':
      return [
        { geometria: new BoxGeometry(0.52, 0.16, 0.52), y: -0.27 },
        { geometria: new BoxGeometry(0.42, 0.05, 0.42), y: -0.165 },
        { geometria: new BoxGeometry(0.2, 0.2, 0.2), y: -0.04 },
      ]
    default:
      return [{ geometria: esfera(0.28), y: 0 }]
  }
}

// Un grupo de piezas con UN solo material compartido: cambiar su color pinta todo el icono.
export function crearIconoSensor3D(clave: ClaveIconoSensor, material: Material): Group {
  const grupo = new Group()
  for (const pieza of piezasDe(clave)) {
    const malla = new Mesh(pieza.geometria, material)
    malla.position.set(pieza.x ?? 0, pieza.y, 0)
    if (pieza.rotX) malla.rotation.x = pieza.rotX
    malla.castShadow = true
    grupo.add(malla)
  }
  grupo.userData.clave = clave
  grupo.userData.material = material
  return grupo
}

export function liberarIconoSensor(icono: Object3D) {
  const materiales = new Set<Material>()
  icono.traverse((objeto) => {
    if (!(objeto instanceof Mesh)) return
    objeto.geometry.dispose()
    const lista = Array.isArray(objeto.material) ? objeto.material : [objeto.material]
    lista.forEach((material) => materiales.add(material))
  })
  materiales.forEach((material) => material.dispose())
}
