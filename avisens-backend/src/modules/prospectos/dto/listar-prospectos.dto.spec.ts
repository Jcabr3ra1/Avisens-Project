import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListarProspectosDto } from './listar-prospectos.dto';

describe('ListarProspectosDto HU-08', () => {
  it('acepta fechas completas y convierte los puntajes del query', async () => {
    const dto = plainToInstance(ListarProspectosDto, {
      fecha_desde: '2026-11-01',
      fecha_hasta: '2026-11-30',
      puntaje_min: '0',
      puntaje_max: '12',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.puntaje_min).toBe(0);
    expect(dto.puntaje_max).toBe(12);
  });
  it('convierte incluir_todos_estados desde query string', async () => {
    const dto = plainToInstance(ListarProspectosDto, { incluir_todos_estados: 'true' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.incluir_todos_estados).toBe(true);
  });
  it.each(['2026-02-30', 'ayer', '2026-11-01T00:00:00Z'])(
    'rechaza fecha %s',
    async (fecha) => {
      const dto = plainToInstance(ListarProspectosDto, { fecha_desde: fecha });
      expect(
        (await validate(dto)).some((error) => error.property === 'fecha_desde'),
      ).toBe(true);
    },
  );
  it.each(['', 'abc', '-1', '13', '1.5'])(
    'rechaza puntaje %s',
    async (puntaje) => {
      const dto = plainToInstance(ListarProspectosDto, {
        puntaje_min: puntaje,
      });
      expect(
        (await validate(dto)).some((error) => error.property === 'puntaje_min'),
      ).toBe(true);
    },
  );
});
