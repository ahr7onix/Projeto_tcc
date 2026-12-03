import {
  BadRequestException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type { Pool } from 'pg';
import { PG_POOL } from '../../database/database.module';
import { logger } from '../../common/logging/logger.service';
import { normalizarDataNascimento } from '../../common/data-nascimento';
import { perfilEstaCompleto } from '../../common/perfil-completo';
import { SessoesService } from '../../common/sessoes/sessoes.service';

/**
 * Em base64 a foto cresce um terço, e o corpo da requisição tem teto de 100 KB
 * (padrão do Express): 70 KB é o que cabe. O CHECK da migration 020 (100 KB)
 * é só a trava final do banco.
 */
const TAMANHO_MAXIMO_FOTO = 70 * 1024;

@Injectable()
export class PerfilService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly sessoes: SessoesService,
  ) {}

  async getMe(idUsuario: string) {
    const result = await this.pool.query(
      `SELECT id_usuario, nome, email, tipo FROM usuario WHERE id_usuario = $1`,
      [idUsuario],
    );
    const u = result.rows[0];
    if (!u) throw new UnauthorizedException();
    return {
      id: String(u.id_usuario),
      nome: u.nome,
      email: u.email,
      role: u.tipo,
      // Mesmo formato do /auth/login: o app do paciente usa este campo para
      // decidir se ainda precisa passar pelo onboarding.
      perfilCompleto: await perfilEstaCompleto(this.pool, String(u.id_usuario), u.tipo),
    };
  }

  /**
   * Trocar a senha encerra as outras sessões da conta: quem entrou com a senha
   * antiga, em outro aparelho, sai na hora. A sessão de quem trocou continua,
   * e também a que a substituiu numa renovação (CO-05 do parecer).
   */
  async update(
    idUsuario: string,
    dto: { nome?: string; senhaAtual?: string; novaSenha?: string },
    sessaoAtual?: string,
  ) {
    if (dto.senhaAtual && dto.novaSenha) {
      const result = await this.pool.query<{ senha: string }>(
        'SELECT senha FROM usuario WHERE id_usuario = $1',
        [idUsuario],
      );
      const ok = await bcrypt.compare(dto.senhaAtual, result.rows[0]?.senha ?? '');
      if (!ok) throw new UnauthorizedException('Senha atual incorreta');
      const hash = await bcrypt.hash(dto.novaSenha, 10);
      await this.pool.query('UPDATE usuario SET senha = $1 WHERE id_usuario = $2', [hash, idUsuario]);
      await this.pool.query(
        `UPDATE refresh_token SET revogado_em = NOW()
          WHERE id_usuario = $1
            AND revogado_em IS NULL
            AND id_token NOT IN (
              -- Sem o filtro de NULL, o NOT IN contra um substituto vazio não
              -- revogaria nada.
              SELECT manter FROM (
                SELECT unnest(ARRAY[id_token, substituto_id]) AS manter FROM refresh_token
                 WHERE id_token = $2 AND id_usuario = $1
              ) atual
               WHERE manter IS NOT NULL
            )`,
        [idUsuario, sessaoAtual ?? null],
      );
      this.sessoes.sessoesEncerradas();
    }
    if (dto.nome) {
      await this.pool.query('UPDATE usuario SET nome = $1 WHERE id_usuario = $2', [dto.nome.trim(), idUsuario]);
    }
    return this.getMe(idUsuario);
  }

  /**
   * Encerra a conta do próprio usuário. Não apaga a linha: glicemias,
   * refeições, mensagens e prontuário estão pendurados nela por CASCADE e
   * precisam continuar existindo. Marca `desativado_em`, o que basta para o
   * login e o refresh recusarem, e derruba as sessões abertas.
   */
  async desativarConta(idUsuario: string, senha: string) {
    const atual = await this.pool.query<{ senha: string; desativado_em: Date | null }>(
      'SELECT senha, desativado_em FROM usuario WHERE id_usuario = $1',
      [idUsuario],
    );
    const u = atual.rows[0];
    if (!u) throw new UnauthorizedException();
    if (u.desativado_em) throw new BadRequestException('Esta conta já está desativada.');

    // Reautenticação: um token roubado não deve conseguir encerrar a conta.
    const ok = await bcrypt.compare(senha, u.senha);
    if (!ok) throw new UnauthorizedException('Senha incorreta');

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE usuario SET desativado_em = NOW(), atualizado_em = NOW()
          WHERE id_usuario = $1 AND desativado_em IS NULL`,
        [idUsuario],
      );
      await client.query(
        `UPDATE refresh_token SET revogado_em = NOW()
          WHERE id_usuario = $1 AND revogado_em IS NULL`,
        [idUsuario],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
    this.sessoes.sessoesEncerradas();

    // Evento de segurança: só o id interno, nada que identifique a pessoa.
    logger.escrever('WARN', 'conta desativada pelo próprio usuário', {
      usuario: idUsuario,
    });

    return { message: 'Conta desativada. Seus dados de saúde foram preservados.' };
  }

  /** A foto volta pronta para a tag de imagem, ou `null` se não houver. */
  async getFoto(idUsuario: string) {
    const { rows } = await this.pool.query<{
      foto: Buffer | null;
      foto_tipo: string | null;
      foto_atualizada_em: Date | null;
    }>(
      'SELECT foto, foto_tipo, foto_atualizada_em FROM usuario WHERE id_usuario = $1',
      [idUsuario],
    );
    const r = rows[0];
    if (!r?.foto || !r.foto_tipo) return { foto: null, atualizadaEm: null };
    return {
      foto: `data:${r.foto_tipo};base64,${r.foto.toString('base64')}`,
      atualizadaEm: r.foto_atualizada_em,
    };
  }

  /**
   * Recebe a imagem em base64 (com ou sem o prefixo `data:`). O tipo é
   * descoberto pelos primeiros bytes, não pelo que o aparelho diz: assim só
   * JPEG e PNG de verdade entram no banco.
   */
  async salvarFoto(idUsuario: string, imagem: string) {
    const base64 = imagem.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new BadRequestException('Imagem inválida');
    }
    const bytes = Buffer.from(base64, 'base64');
    const tipo = this.tipoDaImagem(bytes);
    if (!tipo) throw new BadRequestException('Envie uma foto em JPEG ou PNG');
    if (bytes.length > TAMANHO_MAXIMO_FOTO) {
      throw new BadRequestException('A foto ficou grande demais. Tente outra.');
    }

    await this.pool.query(
      `UPDATE usuario
          SET foto = $2, foto_tipo = $3, foto_atualizada_em = NOW(), atualizado_em = NOW()
        WHERE id_usuario = $1`,
      [idUsuario, bytes, tipo],
    );
    return this.getFoto(idUsuario);
  }

  async removerFoto(idUsuario: string) {
    await this.pool.query(
      `UPDATE usuario
          SET foto = NULL, foto_tipo = NULL, foto_atualizada_em = NULL, atualizado_em = NOW()
        WHERE id_usuario = $1`,
      [idUsuario],
    );
    return { foto: null, atualizadaEm: null };
  }

  private tipoDaImagem(bytes: Buffer): string | null {
    if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.length > 8 && png.every((b, i) => bytes[i] === b)) return 'image/png';
    return null;
  }

  async getPacienteData(idUsuario: string) {
    const result = await this.pool.query(
      `SELECT p.data_nascimento, p.genero, p.tipo_diabetes, p.peso, p.altura, p.restricoes_alergias
       FROM paciente p
       JOIN usuario u ON u.id_usuario = p.id_usuario
       WHERE u.id_usuario = $1`,
      [idUsuario],
    );
    const r = result.rows[0];
    if (!r) return null;
    return {
      dataNascimento: r.data_nascimento ?? null,
      sexo: r.genero ?? null,
      tipoDiabetes: r.tipo_diabetes ?? null,
      peso: r.peso ? Number(r.peso) : null,
      altura: r.altura ? Number(r.altura) : null,
      restricoesAlergias: r.restricoes_alergias ?? null,
    };
  }

  async updatePacienteData(
    idUsuario: string,
    dto: {
      dataNascimento?: string;
      sexo?: string;
      tipoDiabetes?: string;
      peso?: number;
      altura?: number;
      restricoesAlergias?: string;
    },
  ) {
    const fields: string[] = [];
    const values: unknown[] = [];

    const add = (col: string, val: unknown) => {
      fields.push(`${col} = $${values.length + 1}`);
      values.push(val ?? null);
    };

    if (dto.dataNascimento !== undefined) add('data_nascimento', this.normalizarData(dto.dataNascimento));
    if (dto.sexo !== undefined)           add('genero', dto.sexo || null);
    if (dto.tipoDiabetes !== undefined)   add('tipo_diabetes', dto.tipoDiabetes || null);
    if (dto.peso !== undefined)           add('peso', dto.peso ?? null);
    if (dto.altura !== undefined)         add('altura', dto.altura ?? null);
    if (dto.restricoesAlergias !== undefined) add('restricoes_alergias', dto.restricoesAlergias || null);

    if (fields.length > 0) {
      values.push(idUsuario);
      await this.pool.query(
        `UPDATE paciente SET ${fields.join(', ')}
         WHERE id_usuario = $${values.length}`,
        values,
      );
    }

    return this.getPacienteData(idUsuario);
  }

  /**
   * As telas mandam a data no formato brasileiro (DD/MM/AAAA), que o Postgres
   * leria como MM/DD/AAAA — 12/04/1985 viraria dezembro. Converte para ISO
   * antes de gravar; o que já vier em ISO passa direto.
   */
  private normalizarData(valor?: string): string | null {
    return normalizarDataNascimento(valor);
  }
}
