import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { getFoto } from '@/lib/api/perfil';
import { colors, radius } from '@/lib/theme';
import { useAuthStore } from '@/stores/auth';

export const CHAVE_FOTO = ['minha-foto'] as const;

/** A foto do usuário logado; sem foto, a inicial do nome, como antes. */
export function useMinhaFoto() {
  const token = useAuthStore((s) => s.token);
  return useQuery({
    queryKey: CHAVE_FOTO,
    queryFn: getFoto,
    enabled: !!token,
    staleTime: 5 * 60_000,
  });
}

interface Props {
  tamanho: number;
  /** Cor do fundo da inicial (o cabeçalho escuro da Início usa outra). */
  fundo?: string;
  corTexto?: string;
  style?: StyleProp<ViewStyle>;
}

export function AvatarPerfil({ tamanho, fundo = colors.primary, corTexto = colors.textInverse, style }: Props) {
  const nome = useAuthStore((s) => s.user?.nome);
  const { data } = useMinhaFoto();
  const inicial = (nome ?? '?').charAt(0).toUpperCase();
  const forma = { width: tamanho, height: tamanho, borderRadius: radius.pill };

  return (
    <View style={[styles.base, forma, { backgroundColor: fundo }, style]}>
      {data?.foto ? (
        <Image
          source={{ uri: data.foto }}
          style={forma}
          contentFit="cover"
          accessibilityLabel="Sua foto de perfil"
        />
      ) : (
        <Text style={[styles.inicial, { color: corTexto, fontSize: tamanho * 0.38 }]}>{inicial}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  inicial: { fontWeight: '700' },
});
