import type { MensagensEventosService } from '../mensagens/mensagens-eventos.service';
import type { PushService } from '../push/push.service';
import { AvisosService } from './avisos.service';

function servico(enviarPara = jest.fn().mockResolvedValue(1)) {
  const publicarSinal = jest.fn();
  const service = new AvisosService(
    { publicarSinal } as unknown as MensagensEventosService,
    { enviarPara } as unknown as PushService,
  );
  return { service, publicarSinal, enviarPara };
}

describe('AvisosService', () => {
  it('avisa o paciente pelo canal ao vivo e por push quando a nutricionista muda algo', () => {
    const { service, publicarSinal, enviarPara } = servico();

    service.mudancaDoPaciente({ role: 'nutricionista' }, '7', 'plano');

    expect(publicarSinal).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: 'aviso', paraUsuarioId: '7', assunto: 'plano' }),
    );
    expect(enviarPara).toHaveBeenCalledWith('7', expect.objectContaining({ dados: { tipo: 'plano' } }));
  });

  it('não avisa o paciente do que ele mesmo acabou de fazer', () => {
    const { service, publicarSinal, enviarPara } = servico();

    service.mudancaDoPaciente({ role: 'paciente' }, '7', 'lembrete');

    expect(publicarSinal).not.toHaveBeenCalled();
    expect(enviarPara).not.toHaveBeenCalled();
  });

  it('o aviso de convite não manda push de novo (o ConvitesService já manda)', () => {
    const { service, publicarSinal, enviarPara } = servico();

    service.convite('7', 'Convite', 'texto');

    expect(publicarSinal).toHaveBeenCalledWith(
      expect.objectContaining({ assunto: 'convite', titulo: 'Convite', corpo: 'texto' }),
    );
    expect(enviarPara).not.toHaveBeenCalled();
  });

  it('falha no push não vira erro para quem gravou', async () => {
    const { service } = servico(jest.fn().mockRejectedValue(new Error('fora do ar')));

    expect(() => service.mudancaDoPaciente({ role: 'nutricionista' }, '7', 'medida')).not.toThrow();
    await new Promise((r) => setImmediate(r));
  });
});
