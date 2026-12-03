import { BadRequestException } from '@nestjs/common';
import type { Pool } from 'pg';
import type { SessoesService } from '../../common/sessoes/sessoes.service';
import { PerfilService } from './perfil.service';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function servico() {
  const query = jest.fn().mockResolvedValue({ rows: [] });
  const service = new PerfilService({ query } as unknown as Pool, {} as SessoesService);
  return { service, query };
}

describe('PerfilService — foto', () => {
  it('grava JPEG com o tipo descoberto pelos bytes, aceitando o prefixo data:', async () => {
    const { service, query } = servico();

    await service.salvarFoto('7', `data:image/png;base64,${JPEG.toString('base64')}`);

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('UPDATE usuario');
    expect(params[0]).toBe('7');
    expect(Buffer.compare(params[1], JPEG)).toBe(0);
    // O prefixo dizia PNG, mas os bytes são de JPEG: vale o que os bytes dizem.
    expect(params[2]).toBe('image/jpeg');
  });

  it('aceita PNG', async () => {
    const { service, query } = servico();
    await service.salvarFoto('7', PNG.toString('base64'));
    expect(query.mock.calls[0][1][2]).toBe('image/png');
  });

  it('recusa o que não é imagem', async () => {
    const { service, query } = servico();
    const texto = Buffer.from('<svg onload="alert(1)">').toString('base64');

    await expect(service.salvarFoto('7', texto)).rejects.toThrow(BadRequestException);
    await expect(service.salvarFoto('7', 'isto não é base64!')).rejects.toThrow(BadRequestException);
    expect(query).not.toHaveBeenCalled();
  });

  it('recusa foto acima de 70 KB', async () => {
    const { service, query } = servico();
    const grande = Buffer.concat([JPEG, Buffer.alloc(71 * 1024)]);

    await expect(service.salvarFoto('7', grande.toString('base64'))).rejects.toThrow(
      BadRequestException,
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('devolve a foto pronta para a tag de imagem, ou null', async () => {
    const { service, query } = servico();
    query.mockResolvedValueOnce({
      rows: [{ foto: JPEG, foto_tipo: 'image/jpeg', foto_atualizada_em: new Date() }],
    });
    expect((await service.getFoto('7')).foto).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);

    query.mockResolvedValueOnce({ rows: [{ foto: null, foto_tipo: null, foto_atualizada_em: null }] });
    expect((await service.getFoto('7')).foto).toBeNull();
  });
});
