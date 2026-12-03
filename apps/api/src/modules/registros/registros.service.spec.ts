import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import type { AlimentosService } from '../alimentos/alimentos.service';
import type { MensagensEventosService } from '../mensagens/mensagens-eventos.service';
import type { PushService } from '../push/push.service';
import type { VinculosService } from '../vinculos/vinculos.service';
import { RegistrosService } from './registros.service';

function criarPoolMock(respostas: unknown[][]) {
  const query = jest.fn();
  respostas.forEach((rows) => query.mockResolvedValueOnce({ rows, rowCount: rows.length }));
  return { pool: { query } as unknown as Pool, query };
}

/** Alimento como o AlimentosService devolve, já mapeado e com números. */
function alimento(extra: Record<string, unknown> = {}) {
  return {
    id: '3',
    nome: 'Pão de forma integral',
    porcaoG: 100,
    kcal: 253,
    carboidratosG: 43.3,
    proteinasG: 9.4,
    lipidiosG: 3.5,
    fibrasG: 6.9,
    ...extra,
  };
}

function servico(
  respostas: unknown[][],
  alimentos: Partial<AlimentosService> = {},
) {
  const { pool, query } = criarPoolMock(respostas);
  const publicarSinal = jest.fn();
  const service = new RegistrosService(
    pool,
    {} as PushService,
    {} as VinculosService,
    alimentos as AlimentosService,
    { publicarSinal } as unknown as MensagensEventosService,
  );
  return { service, query, publicarSinal };
}

describe('RegistrosService.createGlicemia (aviso ao painel)', () => {
  it('avisa pelo SSE só as nutricionistas com vínculo ativo, sem o valor', async () => {
    const { service, query, publicarSinal } = servico([
      [{ id_paciente: '1' }],
      [{ id_glicemia: 5, valor: '120', momento: 'jejum', observacao: null, data_hora: '2026-12-03T10:00:00.000Z' }],
      [{ id_usuario: '9' }],
    ]);

    await service.createGlicemia('7', { valor: 120, momento: 'jejum' } as never);
    await new Promise((resolve) => setImmediate(resolve));

    const sql = String(query.mock.calls[2][0]);
    expect(sql).toContain('np.ativo = TRUE');
    expect(query.mock.calls[2][1]).toEqual(['7']);
    expect(publicarSinal).toHaveBeenCalledWith({
      tipo: 'registro',
      paraUsuarioId: '9',
      pacienteId: '7',
      registro: 'glicemia',
    });
  });

  it('não derruba o registro se o aviso falhar', async () => {
    const { service, query } = servico([
      [{ id_paciente: '1' }],
      [{ id_glicemia: 5, valor: '120', momento: 'jejum', observacao: null, data_hora: '2026-12-03T10:00:00.000Z' }],
    ]);
    query.mockRejectedValueOnce(new Error('banco caiu'));

    const registro = await service.createGlicemia('7', { valor: 120, momento: 'jejum' } as never);
    await new Promise((resolve) => setImmediate(resolve));
    expect(registro.valor).toBe(120);
  });
});

/** Linha de registro_refeicao como o INSERT devolve, com números em texto. */
function linhaRegistro(extra: Record<string, unknown> = {}) {
  return {
    id_registro: 10,
    descricao: 'Pão de forma integral (50 g)',
    tipo_refeicao: 'cafe',
    carboidratos: '21.7',
    proteinas: '4.7',
    lipidios: '1.8',
    kcal: '126.5',
    id_alimento: 3,
    quantidade_g: '50',
    observacao: null,
    data_hora: '2026-09-04T10:00:00.000Z',
    ...extra,
  };
}

describe('RegistrosService.createRefeicao', () => {
  it('calcula os macronutrientes a partir do alimento e da quantidade', async () => {
    const buscar = jest.fn().mockResolvedValue(alimento());
    const { service, query } = servico(
      [[{ id_paciente: '1' }], [linhaRegistro()]],
      { buscar },
    );

    await service.createRefeicao('7', {
      tipo_refeicao: 'cafe',
      alimentoId: '3',
      quantidadeG: 50,
    });

    expect(buscar).toHaveBeenCalledWith('3');
    const [, parametros] = query.mock.calls[1];
    // Metade da porção de 100 g: metade de cada valor da tabela.
    expect(parametros).toEqual([
      '1',
      'Pão de forma integral (50 g)',
      'cafe',
      21.7,
      4.7,
      1.8,
      126.5,
      '3',
      50,
      null,
    ]);
  });

  it('ignora os carboidratos digitados quando há alimento escolhido', async () => {
    const { service, query } = servico(
      [[{ id_paciente: '1' }], [linhaRegistro()]],
      { buscar: jest.fn().mockResolvedValue(alimento()) },
    );

    await service.createRefeicao('7', {
      tipo_refeicao: 'cafe',
      alimentoId: '3',
      quantidadeG: 50,
      carboidratos: 999,
    });

    const [, parametros] = query.mock.calls[1];
    expect(parametros[3]).toBe(21.7);
  });

  it('mantém o texto livre com os carboidratos informados pelo paciente', async () => {
    const { service, query } = servico([
      [{ id_paciente: '1' }],
      [
        linhaRegistro({
          descricao: 'Arroz, feijão e frango',
          carboidratos: '52',
          proteinas: null,
          lipidios: null,
          kcal: null,
          id_alimento: null,
          quantidade_g: null,
        }),
      ],
    ]);

    const registro = await service.createRefeicao('7', {
      descricao: 'Arroz, feijão e frango',
      tipo_refeicao: 'almoco',
      carboidratos: 52,
    });

    const [, parametros] = query.mock.calls[1];
    expect(parametros[3]).toBe(52);
    expect(parametros[7]).toBeNull();
    expect(registro.alimentoId).toBeNull();
    expect(registro.carboidratos).toBe(52);
  });

  it('recusa alimento sem quantidade', async () => {
    const { service } = servico([[{ id_paciente: '1' }]], {
      buscar: jest.fn(),
    });

    await expect(
      service.createRefeicao('7', { tipo_refeicao: 'cafe', alimentoId: '3' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa registro sem descrição e sem alimento', async () => {
    const { service } = servico([[{ id_paciente: '1' }]]);

    await expect(
      service.createRefeicao('7', { tipo_refeicao: 'cafe' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('recusa registro de quem não tem perfil de paciente', async () => {
    const { service } = servico([[]]);

    await expect(
      service.createRefeicao('7', { descricao: 'Pão', tipo_refeicao: 'cafe' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('RegistrosService.resumoGlicemia', () => {
  const nutricionista = { sub: '5', role: 'nutricionista' };
  /** Linha como a consulta devolve: da medição mais nova para a mais antiga. */
  const linha = (pacienteId: string, valor: string, dia: string, noPeriodo = true) => ({
    paciente_id: pacienteId,
    valor,
    momento: 'jejum',
    dia,
    no_periodo: noPeriodo,
  });

  it('conta por dia, guarda a última medição de cada paciente e o período anterior', async () => {
    const { service } = servico([
      [
        linha('30', '45', '2026-10-28'), // crítico, a última do paciente 30
        linha('31', '120', '2026-10-28'), // normal, a última do paciente 31
        linha('30', '200', '2026-10-27'), // atenção
        linha('31', '60', '2026-09-20', false), // atenção, período anterior
        linha('31', '100', '2026-09-20', false), // normal, período anterior
      ],
    ]);

    const resumo = await service.resumoGlicemia(nutricionista, 30);

    expect(resumo).toEqual({
      dias: 30,
      medicoes: 3,
      foraNoPeriodo: 2,
      foraNoPeriodoAnterior: 1,
      porDia: [
        { data: '2026-10-27', total: 1, fora: 1 },
        { data: '2026-10-28', total: 2, fora: 1 },
      ],
      ultimaPorPaciente: [
        { pacienteId: '30', severidade: 'critico' },
        { pacienteId: '31', severidade: 'normal' },
      ],
    });
  });

  it('limita o período a 90 dias e usa 30 quando o valor não serve', async () => {
    const { service, query } = servico([[], [], []]);

    expect((await service.resumoGlicemia(nutricionista, 365)).dias).toBe(90);
    expect((await service.resumoGlicemia(nutricionista, Number('abc'))).dias).toBe(30);
    expect((await service.resumoGlicemia(nutricionista)).dias).toBe(30);
    expect(query.mock.calls.map(([, params]) => params[0])).toEqual([90, 30, 30]);
  });

  it('recusa perfil desconhecido', async () => {
    const { service } = servico([]);

    await expect(
      service.resumoGlicemia({ sub: '1', role: 'desconhecido' as 'paciente' }, 30),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
