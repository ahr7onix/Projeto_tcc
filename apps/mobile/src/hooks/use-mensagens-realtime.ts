import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { mostrarAviso } from '@/lib/avisos-locais';
import { assinarMensagens, type AssuntoAviso } from '@/lib/api/mensagens-stream';
import { abrirConversa, type Mensagem, type Thread } from '@/lib/api/mensagens';
import { useAuthStore } from '@/stores/auth';

/**
 * Conversa que está aberta na tela, se houver.
 *
 * O canal é assinado uma vez só, no layout das abas, e precisa saber disso
 * para marcar como lida a mensagem que chega com o usuário lendo — é o mesmo
 * papel que a `selecionadaRef` cumpre no painel web.
 */
let conversaEmFoco: string | null = null;

export function marcarConversaEmFoco(contraparteId: string | null): void {
  conversaEmFoco = contraparteId;
}

/**
 * Quem está digitando agora. Fica fora do react-query porque é efêmero: some
 * sozinho em 5 s se o outro lado parar sem avisar (fechou o painel, caiu a rede).
 */
const digitando = new Map<string, ReturnType<typeof setTimeout>>();
const ouvintes = new Set<() => void>();

function avisarOuvintes() {
  ouvintes.forEach((ouvinte) => ouvinte());
}

function marcarDigitando(contraparteId: string, ativo: boolean) {
  const anterior = digitando.get(contraparteId);
  if (anterior) clearTimeout(anterior);
  if (ativo) {
    digitando.set(
      contraparteId,
      setTimeout(() => marcarDigitando(contraparteId, false), 5000),
    );
  } else {
    digitando.delete(contraparteId);
  }
  avisarOuvintes();
}

/** `true` enquanto a outra ponta desta conversa está digitando. */
export function useContraparteDigitando(contraparteId: string): boolean {
  return useSyncExternalStore(
    (ouvinte) => {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },
    () => digitando.has(contraparteId),
  );
}

/** O que recarregar quando a nutricionista muda cada coisa. */
const CHAVES_POR_ASSUNTO: Record<AssuntoAviso, string[][]> = {
  convite: [['convites']],
  plano: [['plano-ativo']],
  lembrete: [['lembretes']],
  medicamento: [['medicamentos'], ['lembretes']],
  restricao: [['restricoes']],
  // A medida também troca peso e altura do cadastro (quadro do Perfil).
  medida: [['antropometria'], ['antropometria-evolucao'], ['perfil-paciente']],
};

/**
 * Acrescenta a mensagem só se ela ainda não estiver na lista.
 *
 * Quem envia recebe a mensagem por dois caminhos — a resposta do POST e o eco
 * do canal em tempo real — e não há ordem garantida entre eles.
 */
function acrescentar(atual: Mensagem[], nova: Mensagem): Mensagem[] {
  return atual.some((m) => m.id === nova.id) ? atual : [...atual, nova];
}

/**
 * Liga o app ao canal SSE: mensagem nova, "digitando" e os avisos da
 * nutricionista (plano, lembretes, convite...) chegam sozinhos, com aviso no
 * topo da tela e a parte que mudou recarregada.
 *
 * Fica montado no layout das abas, e não em cada tela, para haver uma única
 * conexão aberta — a lista de conversas e a conversa aberta leem o mesmo cache
 * do react-query.
 */
export function useMensagensRealtime(): void {
  const queryClient = useQueryClient();
  const token = useAuthStore((estado) => estado.token);

  useEffect(() => {
    if (!token) return;

    function recarregar() {
      queryClient.invalidateQueries({ queryKey: ['conversas'] });
      queryClient.invalidateQueries({ queryKey: ['convites'] });
      if (conversaEmFoco) {
        queryClient.invalidateQueries({ queryKey: ['conversa', conversaEmFoco] });
      }
    }

    const encerrar = assinarMensagens(
      (evento) => {
        // A conversa aberta ganha o balão na hora, sem esperar a rede.
        queryClient.setQueryData<Thread>(['conversa', evento.contraparteId], (atual) =>
          atual ? { ...atual, data: acrescentar(atual.data, evento.mensagem) } : atual,
        );

        if (!evento.mensagem.propria) {
          // Chegou a mensagem: quem digitava terminou.
          marcarDigitando(evento.contraparteId, false);

          if (conversaEmFoco === evento.contraparteId) {
            // Com a conversa na tela, o GET marca como lida na API — assim o
            // contador não sobe enquanto o usuário está justamente lendo.
            abrirConversa(evento.contraparteId).catch(() => undefined);
          } else {
            void mostrarAviso(
              evento.mensagem.remetenteNome || 'Nova mensagem',
              evento.mensagem.conteudo.slice(0, 120),
              { tipo: 'mensagem', contraparteId: evento.contraparteId },
            );
          }
        }

        // A lista mostra última mensagem, horário e não lidas: precisa ser
        // recarregada mesmo com outra conversa aberta.
        queryClient.invalidateQueries({ queryKey: ['conversas'] });
      },
      {
        // Enquanto o canal esteve fora do ar (queda de rede, app em segundo
        // plano) pode ter chegado mensagem: ao voltar, recarrega o que há.
        aoReconectar: recarregar,
        aoDigitar: (evento) => marcarDigitando(evento.contraparteId, evento.digitando),
        aoAviso: (evento) => {
          for (const chave of CHAVES_POR_ASSUNTO[evento.assunto] ?? []) {
            queryClient.invalidateQueries({ queryKey: chave });
          }
          void mostrarAviso(evento.titulo, evento.corpo, { tipo: evento.assunto });
        },
      },
    );

    return encerrar;
  }, [queryClient, token]);
}
