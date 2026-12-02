import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { Prisma } from '@prisma/client';

export const VIGENCIA_CREDENCIALES_INICIALES_MS = 24 * 60 * 60 * 1000;

export async function prepararCredencialesIniciales() {
  const password_temporal = randomBytes(18).toString('base64url');
  const password_hash = await bcrypt.hash(password_temporal, 12);
  return { password_temporal, password_hash };
}

export type CredencialesInicialesPreparadas = Awaited<
  ReturnType<typeof prepararCredencialesIniciales>
>;

// Una carrera por el mismo nombre debe reabrir la transacción completa:
// PostgreSQL deja abortada la anterior cuando falla la restricción única.
export async function conReintentoUsername<T>(
  operacion: () => Promise<T>,
): Promise<T> {
  for (let intento = 0; ; intento++) {
    try {
      return await operacion();
    } catch (error) {
      const target =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.meta?.target
          : undefined;
      const colisionUsername =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        (Array.isArray(target)
          ? target.includes('username')
          : typeof target === 'string' && target.includes('username'));
      if (!colisionUsername || intento >= 4) throw error;
    }
  }
}
