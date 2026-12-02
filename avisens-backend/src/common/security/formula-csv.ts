/** Conserva el texto original, pero evita que una hoja de cálculo lo ejecute. */
export function neutralizarFormulaCsv(texto: string): string {
  const normalizado = texto.normalize('NFKC');
  const esFormula = /^[\t\r\n]/.test(normalizado)
    || /^[=+@-]/.test(normalizado.trimStart());
  return esFormula ? `'${texto}` : texto;
}
