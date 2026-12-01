import type { PrismaClient } from '@prisma/client';
import {
  MAX_ITEMS_INVENTARIO,
  MAX_SENSORES_POR_DISPOSITIVO,
  registrarInventarioDispositivo,
  type ItemInventario,
} from './registrar-inventario';

describe('registrarInventarioDispositivo', () => {
  const prisma = {
    sensor: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn() },
  };
  const dispositivo = { id: 7, galpon_id: 3 };
  let siguienteId: number;

  const registrar = (items: ItemInventario[]) =>
    registrarInventarioDispositivo(
      prisma as unknown as Pick<PrismaClient, 'sensor'>,
      dispositivo,
      items,
    );
  const creados = () =>
    (prisma.sensor.create.mock.calls as Array<[{ data: Record<string, unknown> }]>).map(
      ([arg]) => arg.data,
    );
  const sensor = (parcial: Record<string, unknown>) => ({
    id: 1,
    codigo: 'X-1',
    tipo: 'temperatura',
    canal: null,
    modelo: null,
    estado: 'activo',
    ...parcial,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    siguienteId = 100;
    prisma.sensor.findMany.mockResolvedValue([]);
    prisma.sensor.findFirst.mockResolvedValue(null);
    prisma.sensor.create.mockImplementation(
      ({ data }: { data: { codigo: string } }) =>
        Promise.resolve({ id: siguienteId++, codigo: data.codigo }),
    );
  });

  it('crea temperatura y humedad de un DHT22 con el galpón y el dispositivo del token', async () => {
    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
      { tipo: 'humedad', canal: 'gpio:4', modelo: 'DHT22' },
    ]);

    expect(res).toMatchObject({ creados: 2, existentes: 0, rechazados: 0 });
    const datos = creados();
    expect(datos[0]).toMatchObject({
      galpon_id: 3,
      dispositivo_id: 7,
      tipo: 'temperatura',
      canal: 'gpio:4',
      unidad_medida: '°C',
      modelo: 'DHT22',
    });
    expect(datos[1]).toMatchObject({ tipo: 'humedad', unidad_medida: '%' });
    expect(datos[0].codigo).toMatch(/^TEMPERATURA-G3-[0-9A-F]{12}$/);
  });

  it('un sensor existente, aun retirado, se informa y no se toca ni se crea otro', async () => {
    prisma.sensor.findMany.mockResolvedValue([
      sensor({ id: 5, codigo: 'T-5', canal: 'gpio:4', modelo: 'DHT22', estado: 'retirado' }),
    ]);

    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
    ]);

    expect(res.items[0]).toMatchObject({ resultado: 'existente', sensor_id: 5, codigo: 'T-5' });
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('guarda el tipo y la unidad de la tabla y acepta calidad_de_aire con guion bajo', async () => {
    await registrar([{ tipo: 'calidad_de_aire', canal: 'gpio:35', modelo: 'mq-135' }]);

    expect(creados()[0]).toMatchObject({
      tipo: 'calidad de aire',
      unidad_medida: 'adc',
      modelo: 'MQ-135',
      canal: 'gpio:35',
    });
  });

  it('no crea un segundo MQ-135 ni un segundo HC-SR04 si ya hay uno sin canal (seed)', async () => {
    prisma.sensor.findMany.mockResolvedValue([
      sensor({ id: 8, codigo: 'GAS-G1-01', tipo: 'calidad de aire', modelo: 'MQ-135' }),
      sensor({ id: 9, codigo: 'AGUA-G1-01', tipo: 'nivel_agua', modelo: 'HC-SR04' }),
    ]);

    const res = await registrar([
      { tipo: 'calidad de aire', canal: 'gpio:35', modelo: 'MQ-135' },
      { tipo: 'nivel_agua', canal: 'gpio:34', modelo: 'HC-SR04' },
    ]);

    expect(res).toMatchObject({ creados: 0, existentes: 2, rechazados: 0 });
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('crea el HC-SR04 con unidad cm identificado por el pin ECHO', async () => {
    await registrar([{ tipo: 'nivel_agua', canal: 'gpio:34', modelo: 'HC-SR04' }]);

    expect(creados()[0]).toMatchObject({
      tipo: 'nivel_agua',
      unidad_medida: 'cm',
      canal: 'gpio:34',
      modelo: 'HC-SR04',
    });
  });

  it('rechaza un GPIO que el modelo no admite y no crea nada', async () => {
    const res = await registrar([
      { tipo: 'calidad de aire', canal: 'gpio:25', modelo: 'MQ-135' },
      { tipo: 'temperatura', canal: 'gpio:04', modelo: 'DHT22' },
    ]);

    expect(res.rechazados).toBe(2);
    expect(res.items[0].motivo).toContain('no es un GPIO habilitado');
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('rechaza un tipo que no corresponde al modelo y los modelos desconocidos', async () => {
    const res = await registrar([
      { tipo: 'humedad', canal: 'gpio:4', modelo: 'MQ-135' },
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'BME280' },
    ]);

    expect(res.rechazados).toBe(2);
    expect(res.items[0].motivo).toContain('Modelo o tipo no admitido');
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('rechaza los relés: siguen por su propio registro', async () => {
    const res = await registrar([
      { tipo: 'rele', canal: 'rele:k1', modelo: 'Relé K1' },
    ]);

    expect(res.items[0]).toMatchObject({ resultado: 'rechazado' });
    expect(res.items[0].motivo).toContain('/v1/sensores/reles');
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('rechaza un GPIO que ya usa otro modelo, también dentro del mismo envío', async () => {
    prisma.sensor.findMany.mockResolvedValue([
      sensor({ id: 8, codigo: 'GAS-7', tipo: 'calidad de aire', canal: 'gpio:35', modelo: 'MQ-135' }),
    ]);

    const res = await registrar([
      { tipo: 'nivel_agua', canal: 'gpio:35', modelo: 'HC-SR04' },
    ]);
    expect(res.items[0].motivo).toContain('ya lo usa GAS-7');

    prisma.sensor.findMany.mockResolvedValue([]);
    const mismoEnvio = await registrar([
      { tipo: 'calidad de aire', canal: 'gpio:35', modelo: 'MQ-135' },
      { tipo: 'nivel_agua', canal: 'gpio:35', modelo: 'HC-SR04' },
    ]);
    expect(mismoEnvio).toMatchObject({ creados: 1, rechazados: 1 });
  });

  it('rechaza un ítem repetido en el envío y crea solo uno', async () => {
    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
      { tipo: 'Temperatura', canal: 'gpio:4', modelo: 'dht22' },
    ]);

    expect(res).toMatchObject({ creados: 1, rechazados: 1 });
    expect(res.items[1].motivo).toBe('Ítem repetido en el envío');
  });

  it('un P2002 por carrera se informa como existente', async () => {
    prisma.sensor.create.mockRejectedValue({ code: 'P2002' });
    prisma.sensor.findFirst.mockResolvedValue({ id: 99, codigo: 'T-99' });

    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
    ]);

    expect(res.items[0]).toMatchObject({ resultado: 'existente', sensor_id: 99 });
  });

  it('si el P2002 fue del código y el canal sigue libre, reintenta con otro código', async () => {
    prisma.sensor.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockImplementationOnce(({ data }: { data: { codigo: string } }) =>
        Promise.resolve({ id: 55, codigo: data.codigo }),
      );

    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
    ]);

    expect(res.items[0]).toMatchObject({ resultado: 'creado', sensor_id: 55 });
    expect(prisma.sensor.create).toHaveBeenCalledTimes(2);
  });

  it('otro error de la base no se traga', async () => {
    prisma.sensor.create.mockRejectedValue(new Error('conexión perdida'));

    await expect(
      registrar([{ tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' }]),
    ).rejects.toThrow('conexión perdida');
  });

  it('respeta el tope de sensores por dispositivo (los retirados no cuentan)', async () => {
    const vigentes = Array.from({ length: MAX_SENSORES_POR_DISPOSITIVO }, (_, i) =>
      sensor({ id: i + 1, codigo: `S-${i}`, tipo: 'luminosidad', canal: `rele:k${(i % 4) + 1}`, modelo: 'Otro' }),
    );
    prisma.sensor.findMany.mockResolvedValue([
      ...vigentes,
      sensor({ id: 500, codigo: 'S-OLD', estado: 'retirado' }),
    ]);

    const res = await registrar([
      { tipo: 'temperatura', canal: 'gpio:4', modelo: 'DHT22' },
    ]);

    expect(res.items[0].motivo).toContain('Tope de 24 sensores');
    expect(prisma.sensor.create).not.toHaveBeenCalled();
  });

  it('solo procesa los primeros ítems de un envío demasiado largo', async () => {
    const items: ItemInventario[] = Array.from({ length: MAX_ITEMS_INVENTARIO + 1 }, (_, i) => ({
      tipo: i % 2 === 0 ? 'temperatura' : 'humedad',
      canal: `gpio:${[4, 13, 14, 16, 17, 18, 19, 21][Math.floor(i / 2) % 8]}`,
      modelo: 'DHT22',
    }));

    const res = await registrar(items);

    expect(res.creados).toBe(MAX_ITEMS_INVENTARIO);
    expect(res.items[MAX_ITEMS_INVENTARIO]).toMatchObject({ resultado: 'rechazado' });
  });
});
