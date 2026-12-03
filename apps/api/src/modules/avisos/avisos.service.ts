import { Injectable } from '@nestjs/common';
import {
  type AssuntoAviso,
  MensagensEventosService,
} from '../mensagens/mensagens-eventos.service';
import { PushService } from '../push/push.service';

/** Texto do aviso por assunto e ação. */
const TEXTOS: Record<
  Exclude<AssuntoAviso, 'convite'>,
  { titulo: string; corpo: string }
> = {
  plano: {
    titulo: 'Plano alimentar atualizado',
    corpo: 'Sua nutricionista mudou seu plano alimentar.',
  },
  lembrete: {
    titulo: 'Lembretes atualizados',
    corpo: 'Sua nutricionista mudou seus lembretes.',
  },
  medicamento: {
    titulo: 'Medicamentos atualizados',
    corpo: 'Sua nutricionista mudou sua lista de medicamentos.',
  },
  restricao: {
    titulo: 'Restrições atualizadas',
    corpo: 'Sua nutricionista mudou suas restrições alimentares.',
  },
  medida: {
    titulo: 'Medidas atualizadas',
    corpo: 'Sua nutricionista registrou ou removeu uma medida sua.',
  },
};

/**
 * Avisa o paciente quando a nutricionista muda algo dele.
 *
 * Vai por dois caminhos: o canal SSE (o app aberto mostra o aviso na hora,
 * inclusive no Expo Go, que não recebe push) e o push do Expo (app fechado,
 * só no APK). Nunca lança erro: avisar é extra, o que foi gravado fica.
 */
@Injectable()
export class AvisosService {
  constructor(
    private readonly eventos: MensagensEventosService,
    private readonly push: PushService,
  ) {}

  /**
   * Só avisa quando quem mudou foi a nutricionista: o paciente mexendo nos
   * próprios dados não precisa ser avisado do que acabou de fazer.
   */
  mudancaDoPaciente(
    autor: { role: string },
    idUsuarioPaciente: string,
    assunto: Exclude<AssuntoAviso, 'convite'>,
  ): void {
    if (autor.role !== 'nutricionista') return;
    const { titulo, corpo } = TEXTOS[assunto];
    this.avisar(idUsuarioPaciente, assunto, titulo, corpo, true);
  }

  /** Convite: o push e a central de notificações já saem do ConvitesService. */
  convite(idUsuarioPaciente: string, titulo: string, corpo: string): void {
    this.avisar(idUsuarioPaciente, 'convite', titulo, corpo, false);
  }

  private avisar(
    paraUsuarioId: string,
    assunto: AssuntoAviso,
    titulo: string,
    corpo: string,
    comPush: boolean,
  ) {
    try {
      this.eventos.publicarSinal({
        tipo: 'aviso',
        paraUsuarioId: String(paraUsuarioId),
        assunto,
        titulo,
        corpo,
      });
    } catch {
      // O sinal é em memória; falhar aqui não pode derrubar a gravação.
    }
    if (comPush) {
      this.push
        .enviarPara(String(paraUsuarioId), { titulo, corpo, dados: { tipo: assunto } })
        .catch(() => undefined);
    }
  }
}
