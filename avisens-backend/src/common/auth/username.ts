import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,29}$/;

export function normalizarUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function usernameDesdeNombre(nombre: string, sufijo?: string): string {
  const partes = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (parte) =>
        parte && !['de', 'del', 'la', 'las', 'los', 'y'].includes(parte),
    );
  let base =
    partes.length > 1
      ? `${partes[0]}.${partes[partes.length - 1]}`
      : partes[0] || 'usuario';
  if (base.length < 3) base = `${base}.usuario`;
  if (!sufijo) return base.slice(0, 30).replace(/\.+$/g, '');
  return `${base.slice(0, 30 - sufijo.length - 1).replace(/\.+$/g, '')}.${sufijo}`;
}

// La misma regla en alta, edición, ingreso y recuperación.
export function NombreUsuario() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizarUsername(value) : value,
    ),
    IsString(),
    Length(3, 30, { message: 'El usuario debe tener entre 3 y 30 caracteres' }),
    Matches(USERNAME_PATTERN, {
      message:
        'El usuario debe comenzar con una letra o número y solo admite letras sin tildes, números, punto, guion y guion bajo',
    }),
  );
}
