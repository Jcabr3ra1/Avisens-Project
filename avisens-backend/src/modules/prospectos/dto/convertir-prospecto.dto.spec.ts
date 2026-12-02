import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ConvertirProspectoDto } from './convertir-prospecto.dto';

const base = {
  nombre_completo: 'María López',
  cedula: '1098765432',
  organizacion_nombre: 'Avícola La Esperanza',
  organizacion_nit: '900123456-7',
  organizacion_plan: 'basic',
  granja_nombre: 'La Esperanza',
};

describe('ConvertirProspectoDto (HU-42.1)', () => {
  it('normaliza el NIT y acepta los planes existentes', async () => {
    for (const plan of ['free', 'basic', 'pro', 'enterprise']) {
      const dto = plainToInstance(ConvertirProspectoDto, {
        ...base,
        organizacion_nit: ' 900.123.456-7 ',
        organizacion_plan: plan,
      });
      expect(await validate(dto)).toHaveLength(0);
      expect(dto.organizacion_nit).toBe('900123456-7');
    }
  });

  it.each([undefined, null, '', 'abc', '123'])('rechaza el NIT %s', async (nit) => {
    const dto = plainToInstance(ConvertirProspectoDto, { ...base, organizacion_nit: nit });
    expect((await validate(dto)).some((error) => error.property === 'organizacion_nit')).toBe(true);
  });

  it.each([undefined, null, '', 'premium'])('rechaza el plan %s', async (plan) => {
    const dto = plainToInstance(ConvertirProspectoDto, { ...base, organizacion_plan: plan });
    expect((await validate(dto)).some((error) => error.property === 'organizacion_plan')).toBe(true);
  });
});
