import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AvatarPerfil } from '@/components/AvatarPerfil';
import { Card } from '@/components/Card';
import { CHAVE_DADOS_PACIENTE, getPacienteData } from '@/lib/api/perfil';
import { SEXOS, TIPOS_DIABETES } from '@/types/auth';
import { NutricionistasVinculados } from '@/components/NutricionistasVinculados';
import { ScreenContainer } from '@/components/ScreenContainer';
import { logout } from '@/lib/api/auth';
import { useAuthStore } from '@/stores/auth';
import { colors, radius, spacing, typography } from '@/lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

interface MenuItem {
  key: string;
  label: string;
  icon: IconName;
  tint?: string;
  tintBg?: string;
}

const acessoItems: MenuItem[] = [
  { key: 'editar', label: 'Editar perfil', icon: 'person-outline' },
  { key: 'senha', label: 'Alterar senha', icon: 'lock-closed-outline' },
  {
    key: 'excluir',
    label: 'Excluir conta',
    icon: 'trash-outline',
    tint: colors.danger,
    tintBg: colors.dangerSoft,
  },
];

const navMap: Record<string, string> = {
  editar: '/(tabs)/perfil/editar',
  senha: '/(tabs)/perfil/senha',
  excluir: '/(tabs)/perfil/excluir',
};

const suporteItems: MenuItem[] = [
  { key: 'ajuda', label: 'Central de ajuda', icon: 'help-circle-outline' },
  { key: 'termos', label: 'Termos e privacidade', icon: 'document-text-outline' },
  { key: 'sobre', label: 'Sobre o app', icon: 'information-circle-outline' },
];

export default function PerfilScreen() {
  const { user, signOut } = useAuthStore();
  const role = 'Paciente';
  const { data: dados } = useQuery({
    queryKey: CHAVE_DADOS_PACIENTE,
    queryFn: getPacienteData,
  });

  // Revoga o refresh token no servidor antes de limpar o aparelho; se a rede
  // falhar, o logout local acontece do mesmo jeito.
  async function sair() {
    await logout();
    await signOut();
  }

  return (
    <ScreenContainer eyebrow="Sua conta" title="Perfil">
      <View style={styles.heroCard}>
        <Pressable
          onPress={() => router.push('/(tabs)/perfil/editar' as never)}
          accessibilityRole="button"
          accessibilityLabel="Trocar foto de perfil"
          hitSlop={6}
        >
          <AvatarPerfil tamanho={88} style={styles.avatar} />
          <View style={styles.avatarCamera}>
            <Ionicons name="camera" size={14} color={colors.textInverse} />
          </View>
        </Pressable>
        <Text style={styles.name}>{user?.nome ?? '—'}</Text>
        <Text style={styles.email}>{user?.email ?? '—'}</Text>
        <View style={styles.roleTag}>
          <View style={styles.roleDot} />
          <Text style={styles.roleText}>{role}</Text>
        </View>
      </View>

      <Card title="Dados de saúde">
        {dados ? (
          <View style={styles.dadosGrade}>
            {itensDeSaude(dados).map((item) => (
              <View key={item.rotulo} style={styles.dadoItem}>
                <Text style={styles.dadoRotulo}>{item.rotulo}</Text>
                <Text style={[styles.dadoValor, !item.valor && styles.dadoVazio]}>
                  {item.valor ?? 'Não informado'}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.dadoVazio}>Carregando…</Text>
        )}
        <Pressable
          style={styles.dadosEditar}
          onPress={() => router.push('/(tabs)/perfil/editar' as never)}
          accessibilityRole="button"
        >
          <Ionicons name="create-outline" size={16} color={colors.primary} />
          <Text style={styles.dadosEditarTexto}>Editar dados</Text>
        </Pressable>
      </Card>

      <NutricionistasVinculados />

      <Card title="Conta">
        <View style={styles.menuList}>
          {acessoItems.map((item, i) => (
            <Pressable
              key={item.key}
              style={[styles.menuRow, i > 0 && styles.rowDivider]}
              onPress={() => router.push(navMap[item.key] as never)}
            >
              <View style={[styles.menuIcon, item.tintBg ? { backgroundColor: item.tintBg } : null]}>
                <Ionicons name={item.icon} size={18} color={item.tint ?? colors.primary} />
              </View>
              <Text style={[styles.menuLabel, item.tint ? { color: item.tint } : null]}>
                {item.label}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </Card>

      <Card title="Suporte">
        <View style={styles.menuList}>
          {suporteItems.map((item, i) => (
            <Pressable key={item.key} style={[styles.menuRow, i > 0 && styles.rowDivider]}>
              <View style={styles.menuIcon}>
                <Ionicons name={item.icon} size={18} color={colors.primary} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </Card>

      <Pressable style={styles.signOut} onPress={sair}>
        <Ionicons name="log-out-outline" size={18} color={colors.danger} />
        <Text style={styles.signOutText}>Sair da conta</Text>
      </Pressable>

      <Text style={styles.versao}>{textoDaVersao()}</Text>
    </ScreenContainer>
  );
}

interface DadosPaciente {
  dataNascimento: string | null;
  sexo: string | null;
  tipoDiabetes: string | null;
  peso: number | null;
  altura: number | null;
}

function idade(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const hoje = new Date();
  let anos = hoje.getFullYear() - Number(m[1]);
  const mes = hoje.getMonth() + 1;
  if (mes < Number(m[2]) || (mes === Number(m[2]) && hoje.getDate() < Number(m[3]))) anos -= 1;
  return anos;
}

/** O que o cadastro já tem, para a pessoa conferir sem abrir a edição. */
function itensDeSaude(d: DadosPaciente): { rotulo: string; valor: string | null }[] {
  const anos = d.dataNascimento ? idade(d.dataNascimento) : null;
  const num = (v: number, casas: number) => v.toFixed(casas).replace('.', ',');
  return [
    { rotulo: 'Idade', valor: anos !== null ? `${anos} anos` : null },
    { rotulo: 'Sexo', valor: SEXOS.find((s) => s.value === d.sexo)?.label ?? null },
    {
      rotulo: 'Diabetes',
      valor: TIPOS_DIABETES.find((t) => t.value === d.tipoDiabetes)?.label ?? null,
    },
    { rotulo: 'Peso', valor: d.peso ? `${num(d.peso, 1)} kg` : null },
    { rotulo: 'Altura', valor: d.altura ? `${num(d.altura, 2)} m` : null },
  ];
}

// Versão do app e, se o código veio pela atualização da internet, a data dela:
// é como se confere no celular que a atualização nova já chegou.
function textoDaVersao(): string {
  const versao = `Versão ${Constants.expoConfig?.version ?? '—'}`;
  const data = Updates.isEnabled && !Updates.isEmbeddedLaunch ? Updates.createdAt : null;
  if (!data) return versao;
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${versao} · atualização de ${dois(data.getDate())}/${dois(data.getMonth() + 1)}, ${dois(data.getHours())}:${dois(data.getMinutes())}`;
}

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  avatar: {
    boxShadow: '0 1px 2px rgba(16, 24, 40, 0.04)',
    elevation: 2,
  },
  avatarCamera: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryDark,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dadosGrade: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  dadoItem: { width: '50%', gap: 2, paddingRight: spacing.sm },
  dadoRotulo: { ...typography.caption, color: colors.textMuted },
  dadoValor: { ...typography.body, color: colors.text, fontWeight: '600' },
  dadoVazio: { ...typography.caption, color: colors.textMuted, fontWeight: '400' },
  dadosEditar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    paddingVertical: spacing.xs,
  },
  dadosEditarTexto: { fontSize: 13, fontWeight: '700', color: colors.primary },
  name: {
    ...typography.h2,
    color: colors.text,
    marginTop: spacing.sm,
  },
  email: { ...typography.body, color: colors.textMuted },
  roleTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    marginTop: spacing.xs,
  },
  roleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  roleText: { fontSize: 12, fontWeight: '700', color: colors.primary },

  menuList: { gap: 0 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    marginTop: spacing.xs,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: { ...typography.body, color: colors.text, flex: 1, fontWeight: '500' },

  signOut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSoft,
    paddingVertical: spacing.lg,
    borderRadius: radius.pill,
    marginTop: spacing.sm,
  },
  signOutText: { color: colors.danger, fontWeight: '700', fontSize: 14 },
  versao: { ...typography.caption, color: colors.textMuted, textAlign: 'center' },
});
