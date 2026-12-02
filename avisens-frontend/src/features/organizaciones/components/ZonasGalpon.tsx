import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import Modal from '@shared/ui/Modal/Modal'
import { mensajeDeError } from '@shared/utils/errores'
import { confirmarAccion } from '@shared/ui/ConfirmarAccion/gestorConfirmacion'
import type { Galpon } from '@features/galpones/api/galpones'
import { actualizarZona, crearZona, eliminarZona, listarZonas, type ZonaGalpon } from '@features/galpones/api/zonas'
import { payloadEdicionZona, prepararZona, type FormularioZona } from '../model/zona'
import { PlanoGalpon } from './PlanoGalpon'

const VACIO: FormularioZona = { nombre: '', codigo: '', tipo: '', xInicio: '', yInicio: '', xFin: '', yFin: '', color: '#276b4c' }
const COORDENADAS = [['xInicio', 'X inicio'], ['yInicio', 'Y inicio'], ['xFin', 'X fin'], ['yFin', 'Y fin']] as const

export default function ZonasGalpon({ galpon, onCerrar, onGuardar }: { galpon: Galpon; onCerrar: () => void; onGuardar: () => Promise<void> }) {
  const [zonas, setZonas] = useState<ZonaGalpon[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [form, setForm] = useState<FormularioZona | null>(null)
  const [editando, setEditando] = useState<number | null>(null)
  const secuencia = useRef(0)
  const cargar = useCallback(async () => {
    const version = ++secuencia.current
    setCargando(true)
    try {
      const datos = await listarZonas(galpon.id)
      if (version === secuencia.current) { setZonas(datos.filter((zona) => zona.galpon_id === galpon.id)); setError('') }
    } catch (problema) {
      if (version === secuencia.current) setError(mensajeDeError(problema, 'No se pudieron cargar las zonas.'))
    } finally { if (version === secuencia.current) setCargando(false) }
  }, [galpon.id])
  useEffect(() => { void cargar(); return () => { secuencia.current += 1 } }, [cargar])

  function editar(zona: ZonaGalpon) {
    setEditando(zona.id)
    setError('')
    setForm({ nombre: zona.nombre, codigo: zona.codigo ?? '', tipo: zona.tipo_zona ?? '', xInicio: String(zona.coordenada_x_inicio ?? ''), yInicio: String(zona.coordenada_y_inicio ?? ''), xFin: String(zona.coordenada_x_fin ?? ''), yFin: String(zona.coordenada_y_fin ?? ''), color: zona.color_visualizacion ?? '#276b4c' })
  }
  async function guardar(evento: FormEvent) {
    evento.preventDefault()
    if (!form || guardando) return
    const resultado = prepararZona(form, galpon)
    if (!resultado.payload) { setError(resultado.error); return }
    setGuardando(true)
    setError('')
    try {
      if (editando === null) await crearZona(resultado.payload)
      else await actualizarZona(editando, payloadEdicionZona(resultado.payload))
      setForm(null)
      toast.success(editando === null ? 'Zona creada' : 'Zona actualizada')
      await cargar()
      await onGuardar()
    } catch (problema) { setError(mensajeDeError(problema, 'No se pudo guardar la zona.')) }
    finally { setGuardando(false) }
  }
  async function alternar(zona: ZonaGalpon) {
    if (guardando) return
    if (zona.activa && !(await confirmarAccion({ titulo: '¿Desactivar esta zona?', entidad: zona.nombre, descripcion: 'La zona y sus datos se conservan.', textoConfirmar: 'Desactivar zona', tono: 'aviso' }))) return
    setGuardando(true)
    setError('')
    try {
      if (zona.activa) await eliminarZona(zona.id)
      else await actualizarZona(zona.id, { activa: true })
      toast.success(zona.activa ? 'Zona desactivada' : 'Zona activada')
      await cargar()
      await onGuardar()
    } catch (problema) { setError(mensajeDeError(problema, 'No se pudo cambiar el estado de la zona.')) }
    finally { setGuardando(false) }
  }
  return <Modal titulo={`Zonas · ${galpon.nombre}`} subtitulo="Organiza las áreas dentro de este galpón. Las coordenadas se expresan en metros." variante="lateral" bloqueado={guardando} onCerrar={onCerrar} acciones={<button type="button" className="modal-btn" onClick={onCerrar} disabled={guardando}>Cerrar</button>}>
    {error && <p className="adm-alerta" role="alert">{error}</p>}
    {form ? <form onSubmit={(evento) => void guardar(evento)} className="est-zona-form">
      <h3>{editando === null ? 'Nueva zona' : 'Editar zona'}</h3>
      <fieldset disabled={guardando} className="est-zona-campos">
        <label className="modal-campo"><span>Nombre</span><input required maxLength={100} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /></label>
        <label className="modal-campo"><span>Código (opcional)</span><input maxLength={40} value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></label>
        <label className="modal-campo"><span>Tipo (opcional)</span><input maxLength={40} placeholder="Alimentación, descanso, ventilación…" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })} /></label>
        <fieldset className="est-zona-coordenadas"><legend>Coordenadas opcionales</legend><p>Completa las cuatro o déjalas vacías. Dimensiones: {galpon.ancho_metros ?? 'sin ancho registrado'} × {galpon.largo_metros ?? 'sin largo registrado'} m.</p>
          <div className="modal-fila">{COORDENADAS.map(([campo, etiqueta]) => <label key={campo} className="modal-campo"><span>{etiqueta}</span><input type="number" min="0" max="1000" step="any" value={form[campo]} onChange={(e) => setForm({ ...form, [campo]: e.target.value })} /></label>)}</div>
        </fieldset>
        <label className="modal-campo"><span>Color en el plano</span><input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
      </fieldset>
      <div className="est-zona-acciones"><button type="button" className="modal-btn" disabled={guardando} onClick={() => { setForm(null); setError('') }}>Cancelar</button><button type="submit" className="modal-btn modal-btn--primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar zona'}</button></div>
    </form> : <>
      <button type="button" className="est-boton est-boton--principal" disabled={cargando || guardando} onClick={() => { setEditando(null); setForm({ ...VACIO }); setError('') }}>Nueva zona</button>
      {!cargando && <PlanoGalpon zonas={zonas} ancho_metros={galpon.ancho_metros} largo_metros={galpon.largo_metros} />}
      {cargando ? <p role="status">Cargando zonas…</p> : error && zonas.length === 0 ? <button type="button" className="modal-btn" onClick={() => void cargar()}>Reintentar</button> : zonas.length === 0 ? <p className="est-zonas-vacio">Este galpón todavía no tiene zonas.</p> : <ul className="est-zonas-lista" aria-label={`Zonas de ${galpon.nombre}`}>{zonas.map((zona) => <li key={zona.id}>
        <div><strong>{zona.nombre}</strong><span className={`est-etiqueta ${zona.activa ? 'est-etiqueta--activo' : 'est-etiqueta--inactivo'}`}>{zona.activa ? 'Activa' : 'Inactiva'}</span><p>{[zona.codigo, zona.tipo_zona].filter(Boolean).join(' · ') || 'Sin código ni tipo'}</p>{zona.coordenada_x_inicio !== null && <p>({zona.coordenada_x_inicio}, {zona.coordenada_y_inicio}) → ({zona.coordenada_x_fin}, {zona.coordenada_y_fin}) m</p>}</div>
        <div className="est-zona-acciones"><button type="button" className="modal-btn" disabled={guardando} onClick={() => editar(zona)}>Editar</button><button type="button" className="modal-btn" disabled={guardando} onClick={() => void alternar(zona)}>{zona.activa ? 'Desactivar' : 'Activar'}</button></div>
      </li>)}</ul>}
    </>}
  </Modal>
}
