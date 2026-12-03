import { api } from '@/lib/api';

export interface UpdatePerfilInput {
  nome?: string;
  senhaAtual?: string;
  novaSenha?: string;
}

export interface PacienteDataInput {
  dataNascimento?: string;
  sexo?: string;
  tipoDiabetes?: string;
  peso?: number;
  altura?: number;
  restricoesAlergias?: string;
}

export async function updatePerfil(input: UpdatePerfilInput) {
  const { data } = await api.patch('/perfil', input);
  return data;
}

export const CHAVE_DADOS_PACIENTE = ['perfil-paciente'] as const;

export async function getPacienteData() {
  const { data } = await api.get('/perfil/paciente');
  return data;
}

export async function updatePacienteData(input: PacienteDataInput) {
  const { data } = await api.patch('/perfil/paciente', input);
  return data;
}

export interface FotoPerfil {
  /** Pronta para `<Image source={{ uri }}>` (data URL), ou `null`. */
  foto: string | null;
  atualizadaEm: string | null;
}

export async function getFoto(): Promise<FotoPerfil> {
  const { data } = await api.get('/perfil/foto');
  return data;
}

/** `base64` da imagem já reduzida (sem o prefixo `data:`). */
export async function salvarFoto(base64: string): Promise<FotoPerfil> {
  const { data } = await api.put('/perfil/foto', { imagem: base64 });
  return data;
}

export async function removerFoto(): Promise<FotoPerfil> {
  const { data } = await api.delete('/perfil/foto');
  return data;
}

/**
 * Encerra a conta do próprio usuário (soft delete no servidor). Exige a senha
 * de novo: um aparelho desbloqueado por terceiro não deve conseguir apagar a
 * conta só por já estar logado.
 */
export async function desativarConta(senha: string) {
  const { data } = await api.delete('/perfil', { data: { senha } });
  return data as { message: string };
}
