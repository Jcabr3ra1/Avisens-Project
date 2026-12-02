# Revisión del QA del rol Administrador

**Fecha:** 2026-12-02
**Base:** `fb606121` (`origin/develop`)
**Rama:** `codex/admin-role-qa-2026-12`
**Alcance:** correcciones de las pruebas del rol Administrador en auditoría, CRM, prospectos, chatbot, usuarios y organización (HU-08, HU-34, HU-38, HU-42, HU-44, HU-45, HU-61 y HU-62).

## Resultado

La revisión de código no deja hallazgos críticos, altos o medios abiertos. Se corrigieron controles de acceso al CRM, asignación rotativa de asesores, reasignación, reactivación de prospectos, conversión segura con credenciales temporales, validación y exportación de auditoría, y filtros y exportación del CRM. La reasignación usa una actualización condicionada al estado elegible para que no reabra un prospecto convertido. La API devuelve el rechazo de acceso al CRM en español.

Se agregó bloqueo transaccional al convertir prospectos para impedir conversiones duplicadas. La lista del CRM ahora consulta juntos todos los estados y ordena con un desempate estable. El Excel exporta las filas de la bandeja actual con los filtros visibles aplicados. Las exportaciones CSV neutralizan prefijos de fórmula y escapan saltos de línea. Los errores relacionados con credenciales generadas se muestran como mensajes generales, sin asociarse a controles que ya no existen.

## Verificación ejecutada

- Backend: 144 suites y 2062 pruebas aprobadas con `pnpm exec jest --runInBand`.
- Backend: `pnpm exec tsc --noEmit`, ESLint y `pnpm run build` aprobados.
- Prisma: `prisma validate` aprobado con una `DATABASE_URL` local de validación; no requiere conexión a la base.
- Frontend: 107 archivos de pruebas y 1029 pruebas aprobadas con `npm test`.
- Frontend: `npm run build` y `npm run lint` aprobados. Vite reporta chunks existentes mayores a 500 kB.
- `git diff --check` aprobado.

## Pendiente de validación integrada

No se ejecutaron migraciones ni pruebas e2e contra PostgreSQL real: el daemon de Docker no estaba disponible. Tampoco se hizo recorrido manual en navegador ni se abrió el CSV en Excel/LibreOffice. Los checks del Pull Request deben cubrir la validación e2e antes del merge.

El hallazgo de generación automática de cotización no se considera regresión de este cambio: esa ventana ya existía en `origin/develop` y el CRM permite generarla manualmente.

La exportación de auditoría sigue materializando el resultado completo en memoria. No se observó un fallo con el volumen actual; considerar streaming si el tamaño de la bitácora lo requiere.
