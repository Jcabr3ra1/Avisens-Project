// Generador de reportes PDF (PDF 1.4) armado en el navegador, sin librerías.
//
// Usa fuentes Type1 estándar (Helvetica y Helvetica-Bold) con WinAnsiEncoding
// para renderizar texto vectorial nítido con tildes y eñes en español, tablas
// paginadas, tarjetas de indicadores y paleta corporativa AVISENS.

export const TIPO_PDF = 'application/pdf'

const ANCHO_A4 = 595.28
const ALTO_A4 = 841.89
const MARGEN_X = 36
const MARGEN_TOP = 38
const MARGEN_BOTTOM = 44
const ANCHO_UTIL = ANCHO_A4 - MARGEN_X * 2

export type ColorRgb = [number, number, number]

const COLOR_VERDE: ColorRgb = [0 / 255, 91 / 255, 72 / 255]
const COLOR_TINTA: ColorRgb = [32 / 255, 59 / 255, 50 / 255]
const COLOR_MUTED: ColorRgb = [90 / 255, 110 / 255, 97 / 255]
const COLOR_BLANCO: ColorRgb = [1, 1, 1]
const COLOR_CREMA: ColorRgb = [247 / 255, 246 / 255, 239 / 255]
const COLOR_TINTADO: ColorRgb = [243 / 255, 242 / 255, 233 / 255]
const COLOR_BORDE: ColorRgb = [208 / 255, 207 / 255, 193 / 255]
const COLOR_EXITO_SUAVE: ColorRgb = [233 / 255, 243 / 255, 238 / 255]
const COLOR_EXITO_BORDE: ColorRgb = [185 / 255, 203 / 255, 180 / 255]
const COLOR_EXITO_TEXTO: ColorRgb = [39 / 255, 107 / 255, 76 / 255]

// Mapa de caracteres fuera de ISO-8859-1 hacia códigos WinAnsi (CP1252).
const WINANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85, // …
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
}

function aBytesWinAnsi(texto: string): Uint8Array {
  const bytes: number[] = []
  for (let i = 0; i < texto.length; i += 1) {
    const code = texto.charCodeAt(i)
    if (code >= 0x20 && code <= 0x7e) {
      bytes.push(code)
    } else if (code >= 0xa0 && code <= 0xff) {
      bytes.push(code)
    } else if (code in WINANSI_EXTRA) {
      bytes.push(WINANSI_EXTRA[code])
    } else if (code === 0x2212) {
      // Signo menos Unicode -> guion ASCII
      bytes.push(0x2d)
    } else {
      bytes.push(0x3f) // '?'
    }
  }
  return new Uint8Array(bytes)
}

function pdfLiteralHex(texto: string): string {
  const bytes = aBytesWinAnsi(texto)
  let hex = '<'
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0')
  }
  return `${hex}>`
}

// Estimación conservadora de ancho de texto en Helvetica (en pt).
function estimarAnchoTexto(texto: string, tamano: number, negrita: boolean): number {
  let unidades = 0
  for (let i = 0; i < texto.length; i += 1) {
    const ch = texto[i]
    if (ch === 'i' || ch === 'l' || ch === 'I' || ch === '.' || ch === ',' || ch === ':' || ch === ' ') {
      unidades += 0.28
    } else if (ch === 'm' || ch === 'w' || ch === 'M' || ch === 'W') {
      unidades += 0.82
    } else if (ch >= 'A' && ch <= 'Z') {
      unidades += 0.68
    } else {
      unidades += 0.54
    }
  }
  return unidades * tamano * (negrita ? 1.06 : 1)
}

function truncarTexto(texto: string, anchoMax: number, tamano: number, negrita: boolean): string {
  if (estimarAnchoTexto(texto, tamano, negrita) <= anchoMax) return texto
  let actual = texto
  while (actual.length > 1 && estimarAnchoTexto(`${actual}…`, tamano, negrita) > anchoMax) {
    actual = actual.slice(0, -1)
  }
  return `${actual}…`
}

export interface TarjetaKpiPdf {
  etiqueta: string
  valor: string
  subtexto?: string
}

export interface ColumnaTablaPdf {
  titulo: string
  ancho: number
  alineacion?: 'left' | 'right' | 'center'
}

export interface SeccionFinancieraPdf {
  titulo: string
  items: Array<{
    etiqueta: string
    valor: string
    detalle?: string
    destacado?: boolean
  }>
}

export interface DocumentoPdfConfig {
  titulo: string
  subtitulo: string
  metaLineas: string[]
  codigoBadge?: string
  pieIzquierdo?: string
  kpis?: {
    titulo: string
    tarjetas: TarjetaKpiPdf[]
  }
  financiero?: SeccionFinancieraPdf
  tabla?: {
    titulo: string
    columnas: ColumnaTablaPdf[]
    filas: string[][]
    mensajeVacio?: string
  }
  tablaSecundaria?: {
    titulo: string
    columnas: ColumnaTablaPdf[]
    filas: string[][]
  }
}

class ConstructorPagina {
  private comandos: string[] = []
  public y = ALTO_A4 - MARGEN_TOP

  rect(x: number, y: number, w: number, h: number, relleno?: ColorRgb, borde?: ColorRgb, grosor = 0.75) {
    this.comandos.push('q')
    if (relleno) this.comandos.push(`${relleno[0].toFixed(3)} ${relleno[1].toFixed(3)} ${relleno[2].toFixed(3)} rg`)
    if (borde) {
      this.comandos.push(`${borde[0].toFixed(3)} ${borde[1].toFixed(3)} ${borde[2].toFixed(3)} RG`)
      this.comandos.push(`${grosor.toFixed(2)} w`)
    }
    const op = relleno && borde ? 'B' : relleno ? 'f' : 'S'
    this.comandos.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${op}`)
    this.comandos.push('Q')
  }

  linea(x1: number, y1: number, x2: number, y2: number, color: ColorRgb, grosor = 0.75) {
    this.comandos.push(
      `q ${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} RG ${grosor.toFixed(2)} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`,
    )
  }

  texto(
    contenido: string,
    x: number,
    y: number,
    opciones: {
      tamano?: number
      negrita?: boolean
      color?: ColorRgb
      alineacion?: 'left' | 'right' | 'center'
      anchoMax?: number
    } = {},
  ) {
    const tamano = opciones.tamano ?? 10
    const negrita = opciones.negrita ?? false
    const color = opciones.color ?? COLOR_TINTA
    const alineacion = opciones.alineacion ?? 'left'
    const limpio = opciones.anchoMax
      ? truncarTexto(contenido, opciones.anchoMax, tamano, negrita)
      : contenido
    const ancho = estimarAnchoTexto(limpio, tamano, negrita)
    let xFinal = x
    if (alineacion === 'right') xFinal = x - ancho
    else if (alineacion === 'center') xFinal = x - ancho / 2

    const fuente = negrita ? '/F2' : '/F1'
    this.comandos.push(
      `BT ${fuente} ${tamano.toFixed(1)} Tf ${color[0].toFixed(3)} ${color[1].toFixed(3)} ${color[2].toFixed(3)} rg 1 0 0 1 ${xFinal.toFixed(2)} ${y.toFixed(2)} Tm ${pdfLiteralHex(limpio)} Tj ET`,
    )
  }

  stream(): string {
    return this.comandos.join('\n')
  }
}

export function crearPdfReporte(config: DocumentoPdfConfig): Uint8Array {
  const paginas: ConstructorPagina[] = []
  let pagina = new ConstructorPagina()
  paginas.push(pagina)

  const nuevaPagina = () => {
    pagina = new ConstructorPagina()
    paginas.push(pagina)
  }

  const asegurarEspacio = (necesario: number) => {
    if (pagina.y - necesario < MARGEN_BOTTOM) {
      nuevaPagina()
    }
  }

  // ── Cabecera corporativa ──
  const altoCabecera = 68
  pagina.rect(MARGEN_X, pagina.y - altoCabecera, ANCHO_UTIL, altoCabecera, COLOR_VERDE)
  pagina.texto(config.titulo, MARGEN_X + 14, pagina.y - 24, {
    tamano: 14,
    negrita: true,
    color: COLOR_BLANCO,
    anchoMax: ANCHO_UTIL - 170,
  })
  pagina.texto(config.subtitulo, MARGEN_X + 14, pagina.y - 42, {
    tamano: 9.5,
    color: [220 / 255, 234 / 255, 226 / 255],
    anchoMax: ANCHO_UTIL - 170,
  })
  if (config.codigoBadge) {
    pagina.rect(MARGEN_X + ANCHO_UTIL - 134, pagina.y - 30, 120, 20, COLOR_BLANCO)
    pagina.texto(config.codigoBadge, MARGEN_X + ANCHO_UTIL - 74, pagina.y - 23.5, {
      tamano: 9.5,
      negrita: true,
      color: COLOR_VERDE,
      alineacion: 'center',
      anchoMax: 112,
    })
  }
  config.metaLineas.slice(0, 2).forEach((linea, idx) => {
    pagina.texto(linea, MARGEN_X + ANCHO_UTIL - 14, pagina.y - 44 - idx * 12, {
      tamano: 8,
      color: [220 / 255, 234 / 255, 226 / 255],
      alineacion: 'right',
      anchoMax: 160,
    })
  })
  if (config.metaLineas.length > 2) {
    pagina.texto(config.metaLineas.slice(2).join('  ·  '), MARGEN_X + 14, pagina.y - 57, {
      tamano: 8,
      color: [220 / 255, 234 / 255, 226 / 255],
      anchoMax: ANCHO_UTIL - 170,
    })
  }
  pagina.y -= altoCabecera + 18

  // ── Tarjetas KPI ──
  if (config.kpis && config.kpis.tarjetas.length > 0) {
    const { tarjetas, titulo } = config.kpis
    asegurarEspacio(88)
    pagina.texto(titulo, MARGEN_X, pagina.y, { tamano: 11, negrita: true, color: COLOR_TINTA })
    pagina.linea(MARGEN_X, pagina.y - 5, MARGEN_X + ANCHO_UTIL, pagina.y - 5, COLOR_BORDE)
    pagina.y -= 16

    const gap = 8
    const n = tarjetas.length
    const anchoTarjeta = (ANCHO_UTIL - gap * (n - 1)) / n
    const altoTarjeta = 54
    tarjetas.forEach((t, i) => {
      const tx = MARGEN_X + i * (anchoTarjeta + gap)
      const ty = pagina.y - altoTarjeta
      pagina.rect(tx, ty, anchoTarjeta, altoTarjeta, COLOR_TINTADO, COLOR_BORDE)
      pagina.texto(t.etiqueta.toUpperCase(), tx + 8, pagina.y - 14, {
        tamano: 6.8,
        negrita: true,
        color: COLOR_MUTED,
        anchoMax: anchoTarjeta - 16,
      })
      pagina.texto(t.valor, tx + 8, pagina.y - 33, {
        tamano: 12,
        negrita: true,
        color: COLOR_TINTA,
        anchoMax: anchoTarjeta - 16,
      })
      if (t.subtexto) {
        pagina.texto(t.subtexto, tx + 8, pagina.y - 46, {
          tamano: 7.5,
          color: COLOR_MUTED,
          anchoMax: anchoTarjeta - 16,
        })
      }
    })
    pagina.y -= altoTarjeta + 18
  }

  // ── Bloque financiero opcional ──
  if (config.financiero && config.financiero.items.length > 0) {
    const altoFin = 78
    asegurarEspacio(altoFin + 12)
    const yCaja = pagina.y - altoFin
    pagina.rect(MARGEN_X, yCaja, ANCHO_UTIL, altoFin, COLOR_EXITO_SUAVE, COLOR_EXITO_BORDE)
    pagina.texto(config.financiero.titulo, MARGEN_X + 12, pagina.y - 16, {
      tamano: 10.5,
      negrita: true,
      color: COLOR_TINTA,
    })
    pagina.linea(MARGEN_X + 12, pagina.y - 22, MARGEN_X + ANCHO_UTIL - 12, pagina.y - 22, COLOR_EXITO_BORDE)

    const items = config.financiero.items
    const colW = (ANCHO_UTIL - 24) / items.length
    items.forEach((item, i) => {
      const ix = MARGEN_X + 12 + i * colW
      pagina.texto(item.etiqueta, ix, pagina.y - 36, {
        tamano: 8,
        negrita: true,
        color: COLOR_EXITO_TEXTO,
        anchoMax: colW - 8,
      })
      pagina.texto(item.valor, ix, pagina.y - 53, {
        tamano: 11.5,
        negrita: true,
        color: item.destacado ? COLOR_EXITO_TEXTO : COLOR_TINTA,
        anchoMax: colW - 8,
      })
      if (item.detalle) {
        pagina.texto(item.detalle, ix, pagina.y - 66, {
          tamano: 7,
          color: COLOR_MUTED,
          anchoMax: colW - 8,
        })
      }
    })
    pagina.y -= altoFin + 18
  }

  // ── Renderizador de tablas paginadas ──
  const dibujarTabla = (
    titulo: string,
    columnas: ColumnaTablaPdf[],
    filas: string[][],
    mensajeVacio?: string,
  ) => {
    asegurarEspacio(64)
    pagina.texto(titulo, MARGEN_X, pagina.y, { tamano: 11, negrita: true, color: COLOR_TINTA })
    pagina.linea(MARGEN_X, pagina.y - 5, MARGEN_X + ANCHO_UTIL, pagina.y - 5, COLOR_BORDE)
    pagina.y -= 16

    const sumaAnchos = columnas.reduce((s, c) => s + c.ancho, 0)
    const escala = sumaAnchos > 0 ? ANCHO_UTIL / sumaAnchos : 1
    const anchos = columnas.map((c) => c.ancho * escala)
    const altoEncabezado = 22
    const altoFila = 19

    const dibujarEncabezado = () => {
      pagina.rect(MARGEN_X, pagina.y - altoEncabezado, ANCHO_UTIL, altoEncabezado, COLOR_VERDE)
      let cx = MARGEN_X
      columnas.forEach((col, i) => {
        const w = anchos[i]
        const al = col.alineacion ?? 'left'
        const tx = al === 'right' ? cx + w - 6 : al === 'center' ? cx + w / 2 : cx + 6
        pagina.texto(col.titulo, tx, pagina.y - 14.5, {
          tamano: 8,
          negrita: true,
          color: COLOR_BLANCO,
          alineacion: al,
          anchoMax: w - 12,
        })
        cx += w
      })
      pagina.y -= altoEncabezado
    }

    dibujarEncabezado()

    if (filas.length === 0) {
      pagina.rect(MARGEN_X, pagina.y - 26, ANCHO_UTIL, 26, COLOR_CREMA, COLOR_BORDE)
      pagina.texto(mensajeVacio ?? 'Sin registros disponibles.', MARGEN_X + ANCHO_UTIL / 2, pagina.y - 16, {
        tamano: 8.5,
        color: COLOR_MUTED,
        alineacion: 'center',
        anchoMax: ANCHO_UTIL - 20,
      })
      pagina.y -= 40
      return
    }

    filas.forEach((fila, indiceFila) => {
      if (pagina.y - altoFila < MARGEN_BOTTOM) {
        nuevaPagina()
        dibujarEncabezado()
      }
      const fondo = indiceFila % 2 === 1 ? COLOR_CREMA : COLOR_BLANCO
      pagina.rect(MARGEN_X, pagina.y - altoFila, ANCHO_UTIL, altoFila, fondo, COLOR_BORDE, 0.4)
      let cx = MARGEN_X
      columnas.forEach((col, i) => {
        const w = anchos[i]
        const al = col.alineacion ?? 'left'
        const tx = al === 'right' ? cx + w - 6 : al === 'center' ? cx + w / 2 : cx + 6
        pagina.texto(fila[i] ?? '—', tx, pagina.y - 13, {
          tamano: 8,
          negrita: i === 0,
          color: COLOR_TINTA,
          alineacion: al,
          anchoMax: w - 12,
        })
        cx += w
      })
      pagina.y -= altoFila
    })

    pagina.y -= 14
  }

  if (config.tabla) {
    dibujarTabla(config.tabla.titulo, config.tabla.columnas, config.tabla.filas, config.tabla.mensajeVacio)
  }
  if (config.tablaSecundaria) {
    dibujarTabla(config.tablaSecundaria.titulo, config.tablaSecundaria.columnas, config.tablaSecundaria.filas)
  }

  // ── Pies de página en todas las páginas ──
  const totalPaginas = paginas.length
  const pieIzq = config.pieIzquierdo ?? 'Avisens Cloud · Sistema de Monitoreo y Gestión Avícola'
  paginas.forEach((pag, idx) => {
    const yPie = 26
    pag.linea(MARGEN_X, yPie + 10, MARGEN_X + ANCHO_UTIL, yPie + 10, COLOR_BORDE, 0.5)
    pag.texto(pieIzq, MARGEN_X, yPie, { tamano: 7.5, color: COLOR_MUTED, anchoMax: ANCHO_UTIL - 90 })
    pag.texto(`Página ${idx + 1} de ${totalPaginas}`, MARGEN_X + ANCHO_UTIL, yPie, {
      tamano: 7.5,
      color: COLOR_MUTED,
      alineacion: 'right',
    })
  })

  return empaquetarPdf(paginas.map((p) => p.stream()))
}

function empaquetarPdf(streams: string[]): Uint8Array {
  const codificador = new TextEncoder()
  const objetos: string[] = []
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold
  const numFuentesBase = 3
  const primerObjPagina = 5
  const idsPaginas: number[] = []

  streams.forEach((_, idx) => {
    idsPaginas.push(primerObjPagina + idx * 2)
  })

  objetos.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  objetos.push(`2 0 obj\n<< /Type /Pages /Kids [${idsPaginas.map((id) => `${id} 0 R`).join(' ')}] /Count ${idsPaginas.length} >>\nendobj\n`)
  objetos.push(`${numFuentesBase} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`)
  objetos.push(`${numFuentesBase + 1} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`)

  streams.forEach((contenido, idx) => {
    const idPagina = primerObjPagina + idx * 2
    const idStream = idPagina + 1
    const longitud = codificador.encode(contenido).length
    objetos.push(
      `${idPagina} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ANCHO_A4.toFixed(2)} ${ALTO_A4.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idStream} 0 R >>\nendobj\n`,
    )
    objetos.push(`${idStream} 0 obj\n<< /Length ${longitud} >>\nstream\n${contenido}\nendstream\nendobj\n`)
  })

  const partes: Uint8Array[] = []
  const cabecera = codificador.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  partes.push(cabecera)

  const offsets: number[] = [0]
  let desplazamiento = cabecera.length

  for (const obj of objetos) {
    offsets.push(desplazamiento)
    const bytes = codificador.encode(obj)
    partes.push(bytes)
    desplazamiento += bytes.length
  }

  const xrefInicio = desplazamiento
  const lineasXref = [
    'xref',
    `0 ${objetos.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objetos.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefInicio),
    '%%EOF\n',
  ]
  const pieBytes = codificador.encode(lineasXref.join('\n'))
  partes.push(pieBytes)

  const total = partes.reduce((acc, p) => acc + p.length, 0)
  const salida = new Uint8Array(total)
  let pos = 0
  for (const p of partes) {
    salida.set(p, pos)
    pos += p.length
  }
  return salida
}
