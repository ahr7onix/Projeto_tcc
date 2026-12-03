import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../../database/database.module';
import { avaliarGlicemia, type SeveridadeAlerta } from '../../common/glicemia/glicemia';
import { valoresParaQuantidade } from '../../common/nutricao/nutricao';
import { AlimentosService } from '../alimentos/alimentos.service';
import { MensagensEventosService } from '../mensagens/mensagens-eventos.service';
import { PushService } from '../push/push.service';
import { VinculosService } from '../vinculos/vinculos.service';
import type { CreateGlicemiaDto } from './dto/create-glicemia.dto';
import type { CreateRefeicaoDto } from './dto/create-refeicao.dto';

const MOMENTO_MAP: Record<string, string> = {
  pre: 'pre_prandial',
  pos: 'pos_prandial',
};

// Períodos que a tela Início oferece: 7, 30 e 90 dias.
const DIAS_PADRAO_RESUMO = 30;
const DIAS_MAXIMO_RESUMO = 90;

@Injectable()
export class RegistrosService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly push: PushService,
    private readonly vinculos: VinculosService,
    private readonly alimentos: AlimentosService,
    private readonly eventos: MensagensEventosService,
  ) {}

  /**
   * Avisa pelo SSE os nutricionistas com vínculo ativo, para o painel aberto
   * recarregar na hora. Não espera nem falha o registro: o painel ainda
   * recarrega sozinho a cada 30 s.
   */
  private avisarNutricionistas(idUsuarioPaciente: string, registro: 'glicemia' | 'refeicao') {
    Promise.resolve()
      .then(() =>
        this.pool.query<{ id_usuario: string }>(
          `SELECT n.id_usuario
             FROM nutricionista_paciente np
             JOIN paciente p      ON p.id_paciente = np.id_paciente
             JOIN nutricionista n ON n.id_nutricionista = np.id_nutricionista
            WHERE np.ativo = TRUE AND p.id_usuario = $1`,
          [idUsuarioPaciente],
        ),
      )
      .then(({ rows }) => {
        for (const row of rows) {
          this.eventos.publicarSinal({
            tipo: 'registro',
            paraUsuarioId: String(row.id_usuario),
            pacienteId: String(idUsuarioPaciente),
            registro,
          });
        }
      })
      .catch(() => undefined);
  }

  async findAll(
    usuario: { sub: string; role: string },
    filters: { pacienteId?: string; dias?: number; tipo?: string },
  ) {
    const { pacienteId, dias = 30, tipo } = filters;
    const params: unknown[] = [dias];
    const escopo = await this.montarEscopo(usuario, pacienteId, params);
    const conditions: string[] = [
      'rg.data_hora > NOW() - ($1 || \' days\')::INTERVAL',
      escopo,
    ];

    const glicemiaRows =
      tipo === 'refeicao'
        ? []
        : (
            await this.pool.query(
              `SELECT
                 rg.id_glicemia AS id,
                 'glicemia' AS tipo,
                 rg.valor,
                 rg.momento,
                 rg.observacao,
                 rg.data_hora,
                 u.id_usuario AS paciente_id,
                 u.nome AS paciente_nome
               FROM registro_glicemia rg
               JOIN paciente p ON p.id_paciente = rg.id_paciente
               JOIN usuario u ON u.id_usuario = p.id_usuario
               WHERE ${conditions.join(' AND ')}
               ORDER BY rg.data_hora DESC`,
              params,
            )
          ).rows;

    const refeicaoConditions = [
      `rr.data_hora > NOW() - ($1 || ' days')::INTERVAL`,
      escopo,
    ];

    const refeicaoRows =
      tipo === 'glicemia'
        ? []
        : (
            await this.pool.query(
              `SELECT
                 rr.id_registro AS id,
                 'refeicao' AS tipo,
                 rr.descricao,
                 rr.tipo_refeicao,
                 rr.carboidratos,
                 rr.proteinas,
                 rr.lipidios,
                 rr.kcal,
                 rr.quantidade_g,
                 a.id_alimento,
                 a.nome AS alimento_nome,
                 rr.observacao,
                 rr.data_hora,
                 u.id_usuario AS paciente_id,
                 u.nome AS paciente_nome
               FROM registro_refeicao rr
               LEFT JOIN alimento a ON a.id_alimento = rr.id_alimento
               JOIN paciente p ON p.id_paciente = rr.id_paciente
               JOIN usuario u ON u.id_usuario = p.id_usuario
               WHERE ${refeicaoConditions.join(' AND ')}
               ORDER BY rr.data_hora DESC`,
              params,
            )
          ).rows;

    const data = [...glicemiaRows, ...refeicaoRows].sort(
      (a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime(),
    );

    return {
      data: data.map((r) => ({
        id: String(r.id),
        tipo: r.tipo,
        valor: r.valor != null ? Number(r.valor) : null,
        alerta:
          r.tipo === 'glicemia' && r.valor != null
            ? avaliarGlicemia(Number(r.valor), r.momento)
            : null,
        momento: r.momento ?? null,
        descricao: r.descricao ?? null,
        tipoRefeicao: r.tipo_refeicao ?? null,
        carboidratos: r.carboidratos != null ? Number(r.carboidratos) : null,
        proteinas: r.proteinas != null ? Number(r.proteinas) : null,
        lipidios: r.lipidios != null ? Number(r.lipidios) : null,
        kcal: r.kcal != null ? Number(r.kcal) : null,
        quantidadeG: r.quantidade_g != null ? Number(r.quantidade_g) : null,
        // Sem alimento vinculado o registro veio de texto livre, e aí os
        // macronutrientes acima são o que o paciente informou, não uma conta.
        alimento:
          r.id_alimento != null
            ? { id: String(r.id_alimento), nome: r.alimento_nome }
            : null,
        observacao: r.observacao ?? null,
        dataHora: r.data_hora,
        pacienteId: String(r.paciente_id),
        pacienteNome: r.paciente_nome,
      })),
      meta: {
        glicemiaCount: glicemiaRows.length,
        refeicaoCount: refeicaoRows.length,
        total: data.length,
      },
    };
  }

  /**
   * Última glicemia registrada, sem o corte de dias que `findAll` aplica —
   * para não esconder o único dado que existe de quem não registra há mais
   * de 30 dias (o alerta precisa saber que o dado está velho, não sumir com ele).
   */
  async ultimaGlicemia(
    usuario: { sub: string; role: string },
    pacienteId?: string,
  ) {
    const params: unknown[] = [];
    const escopo = await this.montarEscopo(usuario, pacienteId, params);

    const result = await this.pool.query(
      `SELECT rg.valor, rg.momento, rg.data_hora
         FROM registro_glicemia rg
         JOIN paciente p ON p.id_paciente = rg.id_paciente
         JOIN usuario u ON u.id_usuario = p.id_usuario
        WHERE ${escopo}
        ORDER BY rg.data_hora DESC
        LIMIT 1`,
      params,
    );

    const r = result.rows[0];
    if (!r) return { registro: null };

    const valor = Number(r.valor);
    const dataHora: Date = r.data_hora;
    const minutosDesdeRegistro = Math.floor(
      (Date.now() - new Date(dataHora).getTime()) / 60000,
    );

    return {
      registro: {
        valor,
        momento: r.momento,
        dataHora,
        minutosDesdeRegistro,
        avaliacao: avaliarGlicemia(valor, r.momento),
      },
    };
  }

  /**
   * O que a tela Início do painel mostra, já contado: medições e alertas por
   * dia, a última medição de cada paciente e quantas ficaram fora da faixa no
   * período anterior, para a comparação.
   *
   * A Início baixava todas as glicemias de 90 dias de todos os pacientes
   * (10,8 MB com 50 pacientes) a cada 30 s só para contar isso no navegador
   * (Obsidian "TCC NutriCare/Análise de desempenho", item 2.3). A classificação continua sendo a
   * do `avaliarGlicemia`: a regra clínica não é repetida em SQL.
   */
  async resumoGlicemia(usuario: { sub: string; role: string }, diasInformado?: number) {
    const dias =
      diasInformado && Number.isInteger(diasInformado) && diasInformado > 0
        ? Math.min(diasInformado, DIAS_MAXIMO_RESUMO)
        : DIAS_PADRAO_RESUMO;
    const params: unknown[] = [dias];
    const escopo = await this.montarEscopo(usuario, undefined, params);

    // O dia é o do Brasil: em UTC, a medição das 22h caía no dia seguinte.
    const { rows } = await this.pool.query<{
      paciente_id: string;
      valor: string;
      momento: string;
      dia: string;
      no_periodo: boolean;
    }>(
      `SELECT u.id_usuario AS paciente_id,
              rg.valor,
              rg.momento,
              to_char(rg.data_hora AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS dia,
              rg.data_hora > NOW() - make_interval(days => $1::int) AS no_periodo
         FROM registro_glicemia rg
         JOIN paciente p ON p.id_paciente = rg.id_paciente
         JOIN usuario u ON u.id_usuario = p.id_usuario
        WHERE rg.data_hora > NOW() - make_interval(days => $1::int * 2)
          AND ${escopo}
        ORDER BY rg.data_hora DESC`,
      params,
    );

    const porDia = new Map<string, { data: string; total: number; fora: number }>();
    const ultimaPorPaciente = new Map<string, SeveridadeAlerta>();
    let medicoes = 0;
    let foraNoPeriodoAnterior = 0;

    for (const r of rows) {
      const { severidade } = avaliarGlicemia(Number(r.valor), r.momento);
      const fora = severidade !== 'normal';
      if (!r.no_periodo) {
        if (fora) foraNoPeriodoAnterior += 1;
        continue;
      }
      medicoes += 1;
      // Da mais nova para a mais antiga: a primeira de cada paciente é a última dele.
      const pacienteId = String(r.paciente_id);
      if (!ultimaPorPaciente.has(pacienteId)) ultimaPorPaciente.set(pacienteId, severidade);
      const dia = porDia.get(r.dia) ?? { data: r.dia, total: 0, fora: 0 };
      dia.total += 1;
      if (fora) dia.fora += 1;
      porDia.set(r.dia, dia);
    }

    const serie = [...porDia.values()].sort((a, b) => a.data.localeCompare(b.data));
    return {
      dias,
      medicoes,
      foraNoPeriodo: serie.reduce((soma, d) => soma + d.fora, 0),
      foraNoPeriodoAnterior,
      porDia: serie,
      ultimaPorPaciente: [...ultimaPorPaciente].map(([pacienteId, severidade]) => ({
        pacienteId,
        severidade,
      })),
    };
  }

  /**
   * Recorta a consulta ao que o usuário logado tem direito de ver.
   *
   * Antes disso o `pacienteId` vinha solto da query string e ninguém o conferia:
   * qualquer conta autenticada lia a glicemia de qualquer paciente, e sem
   * `pacienteId` a resposta trazia os registros do sistema inteiro. Como são
   * dados de saúde, o filtro tem que nascer aqui no servidor.
   *
   * A expressão devolvida entra no WHERE das duas consultas (glicemia e
   * refeição), que fazem o mesmo JOIN com `paciente p` e `usuario u`.
   */
  private async montarEscopo(
    usuario: { sub: string; role: string },
    pacienteId: string | undefined,
    params: unknown[],
  ): Promise<string> {
    if (usuario.role === 'paciente') {
      if (pacienteId && pacienteId !== usuario.sub) {
        throw new ForbiddenException('Você só pode consultar os seus registros');
      }
      params.push(usuario.sub);
      return `u.id_usuario = $${params.length}`;
    }

    if (usuario.role === 'nutricionista') {
      if (pacienteId) {
        const vinculado = await this.vinculos.existeVinculo(usuario.sub, pacienteId);
        if (!vinculado) {
          throw new ForbiddenException('Paciente não vinculado a você');
        }
        params.push(pacienteId);
        return `u.id_usuario = $${params.length}`;
      }
      // Sem filtro explícito, a tela de registros mostra os pacientes ativos dele.
      params.push(usuario.sub);
      return `p.id_paciente IN (
                SELECT np.id_paciente
                  FROM nutricionista_paciente np
                  JOIN nutricionista n ON n.id_nutricionista = np.id_nutricionista
                 WHERE n.id_usuario = $${params.length}
                   AND np.ativo = TRUE)`;
    }

    // Qualquer outro perfil fica de fora.
    throw new ForbiddenException('Perfil sem acesso a registros clínicos');
  }

  async createGlicemia(idUsuario: string, dto: CreateGlicemiaDto) {
    const pacienteResult = await this.pool.query<{ id_paciente: string }>(
      'SELECT id_paciente FROM paciente WHERE id_usuario = $1',
      [idUsuario],
    );
    if (!pacienteResult.rows[0]) throw new NotFoundException('Perfil de paciente não encontrado');
    const idPaciente = pacienteResult.rows[0].id_paciente;

    const momento = MOMENTO_MAP[dto.momento] ?? dto.momento;

    const result = await this.pool.query(
      `INSERT INTO registro_glicemia (id_paciente, valor, momento, observacao)
       VALUES ($1, $2, $3, $4)
       RETURNING id_glicemia, valor, momento, observacao, data_hora`,
      [idPaciente, dto.valor, momento, dto.observacao ?? null],
    );

    const r = result.rows[0];
    const valor = Number(r.valor);
    const alerta = avaliarGlicemia(valor, r.momento);

    if (alerta.severidade === 'critico') {
      this.push
        .notificarNutricionistasDoPaciente(idUsuario, {
          titulo: 'Alerta glicêmico crítico',
          corpo: `Um paciente registrou ${valor} mg/dL (${alerta.classificacao.replace('_', ' ')}).`,
          dados: { tipo: 'alerta_glicemia', pacienteId: idUsuario, valor },
        })
        .catch(() => undefined);
    }
    this.avisarNutricionistas(idUsuario, 'glicemia');

    return {
      id: String(r.id_glicemia),
      tipo: 'glicemia',
      valor,
      momento: r.momento,
      observacao: r.observacao,
      dataHora: r.data_hora,
      alerta,
    };
  }

  /**
   * Registro de refeição em dois caminhos:
   *
   * - texto livre, com os carboidratos que o paciente informa de cabeça;
   * - alimento da tabela nutricional mais a quantidade, e aí a conta é do
   *   sistema. É este segundo caminho que sustenta a contagem de carboidratos
   *   do briefing: o paciente escolhe "pão integral, 50 g" e não precisa saber
   *   quantos gramas de carboidrato isso dá.
   */
  async createRefeicao(idUsuario: string, dto: CreateRefeicaoDto) {
    const pacienteResult = await this.pool.query<{ id_paciente: string }>(
      'SELECT id_paciente FROM paciente WHERE id_usuario = $1',
      [idUsuario],
    );
    if (!pacienteResult.rows[0]) throw new NotFoundException('Perfil de paciente não encontrado');
    const idPaciente = pacienteResult.rows[0].id_paciente;

    let descricao = dto.descricao?.trim() || null;
    let idAlimento: string | null = null;
    let quantidadeG: number | null = null;
    let carboidratos = dto.carboidratos ?? null;
    let proteinas: number | null = null;
    let lipidios: number | null = null;
    let kcal: number | null = null;

    if (dto.alimentoId) {
      if (!dto.quantidadeG) {
        throw new BadRequestException(
          'Informe a quantidade consumida do alimento escolhido',
        );
      }
      // `buscar` recusa alimento inexistente ou desativado, então o registro
      // nunca aponta para uma linha que sumiu da tabela.
      const alimento = await this.alimentos.buscar(dto.alimentoId);
      const calculado = valoresParaQuantidade(alimento, dto.quantidadeG);

      idAlimento = alimento.id;
      quantidadeG = calculado.quantidadeG;
      // O que o paciente digitou não compete com a tabela: vale a conta.
      carboidratos = calculado.carboidratosG;
      proteinas = calculado.proteinasG;
      lipidios = calculado.lipidiosG;
      kcal = calculado.kcal;
      descricao = descricao ?? `${alimento.nome} (${calculado.quantidadeG} g)`;
    }

    if (!descricao) {
      throw new BadRequestException(
        'Descreva a refeição ou escolha um alimento da tabela',
      );
    }

    const result = await this.pool.query(
      `INSERT INTO registro_refeicao
         (id_paciente, descricao, tipo_refeicao, carboidratos, proteinas,
          lipidios, kcal, id_alimento, quantidade_g, observacao)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id_registro, descricao, tipo_refeicao, carboidratos, proteinas,
                 lipidios, kcal, id_alimento, quantidade_g, observacao, data_hora`,
      [
        idPaciente,
        descricao,
        dto.tipo_refeicao,
        carboidratos,
        proteinas,
        lipidios,
        kcal,
        idAlimento,
        quantidadeG,
        dto.observacao ?? null,
      ],
    );

    const r = result.rows[0];
    this.avisarNutricionistas(idUsuario, 'refeicao');
    return {
      id: String(r.id_registro),
      tipo: 'refeicao',
      descricao: r.descricao,
      tipoRefeicao: r.tipo_refeicao,
      carboidratos: r.carboidratos != null ? Number(r.carboidratos) : null,
      proteinas: r.proteinas != null ? Number(r.proteinas) : null,
      lipidios: r.lipidios != null ? Number(r.lipidios) : null,
      kcal: r.kcal != null ? Number(r.kcal) : null,
      alimentoId: r.id_alimento != null ? String(r.id_alimento) : null,
      quantidadeG: r.quantidade_g != null ? Number(r.quantidade_g) : null,
      observacao: r.observacao,
      dataHora: r.data_hora,
    };
  }
}
