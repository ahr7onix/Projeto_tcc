import { Redirect, Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useMensagensRealtime } from '@/hooks/use-mensagens-realtime';
import { listarConversas } from '@/lib/api/mensagens';
import { useAuthStore } from '@/stores/auth';
import { colors } from '@/lib/theme';

export default function TabsLayout() {
  const { token, user, isHydrated } = useAuthStore();
  // No Android o app desenha por baixo da barra do sistema (os botões ◁ ○ □ ou a
  // linha de gestos); a barra de abas soma essa altura para não ficar coberta.
  const { bottom } = useSafeAreaInsets();

  // Uma conexao para o app inteiro: a lista de conversas e a conversa aberta
  // recebem mensagem nova mesmo com o usuario em outra aba.
  useMensagensRealtime();

  // Número vermelho na aba Mensagens. O canal ao vivo invalida ['conversas']
  // a cada mensagem nova, e abrir a conversa zera o contador.
  const { data: conversas } = useQuery({
    queryKey: ['conversas'],
    queryFn: listarConversas,
    enabled: !!token,
  });
  const naoLidas = (conversas ?? []).reduce((soma, c) => soma + c.naoLidas, 0);

  if (isHydrated && !token) {
    return <Redirect href="/(auth)" />;
  }
  if (isHydrated && user?.role === 'paciente' && !user.perfilCompleto) {
    return <Redirect href="/onboarding/paciente" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 90 : 74 + bottom,
          paddingTop: 8,
          paddingBottom: Platform.OS === 'ios' ? 28 : 12 + bottom,
          boxShadow: '0 -1px 2px rgba(16, 24, 40, 0.04)',
          elevation: 4,
        },
        // Em celular de 360 de largura "Alimentação" não cabe na aba e virava
        // "Alimenta…": o texto encolhe um pouco só quando não cabe.
        tabBarLabel: ({ color, children }) => (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            style={{ color, fontSize: 10, fontWeight: '600', marginTop: 2 }}
          >
            {children}
          </Text>
        ),
        tabBarItemStyle: {
          paddingVertical: 2,
          minHeight: 48,
        },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen
        name="home/index"
        options={{
          title: 'Início',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="alimentacao/index"
        options={{
          title: 'Alimentação',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'restaurant' : 'restaurant-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="registros/index"
        options={{
          title: 'Registros',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'add-circle' : 'add-circle-outline'}
              size={26}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="mensagens/index"
        options={{
          title: 'Mensagens',
          tabBarBadge: naoLidas > 0 ? (naoLidas > 99 ? '99+' : naoLidas) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger, fontSize: 10 },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'chatbubbles' : 'chatbubbles-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="saude/index"
        options={{
          title: 'Saúde',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? 'heart' : 'heart-outline'} size={22} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="perfil/index"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'person' : 'person-outline'}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen name="alimentacao/alimentos/index" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/alimentos/[id]" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/receitas/index" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/receitas/[id]" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/conteudos/index" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/conteudos/[id]" options={{ href: null }} />
      <Tabs.Screen name="alimentacao/restricoes" options={{ href: null }} />
      <Tabs.Screen name="registros/glicemia" options={{ href: null }} />
      <Tabs.Screen name="registros/refeicao" options={{ href: null }} />
      <Tabs.Screen name="saude/lembretes" options={{ href: null }} />
      <Tabs.Screen name="saude/medidas" options={{ href: null }} />
      <Tabs.Screen name="saude/humor" options={{ href: null }} />
      <Tabs.Screen name="saude/medicamentos" options={{ href: null }} />
      <Tabs.Screen name="perfil/editar" options={{ href: null }} />
      <Tabs.Screen name="perfil/senha" options={{ href: null }} />
      <Tabs.Screen name="perfil/excluir" options={{ href: null }} />
      <Tabs.Screen name="mensagens/[id]" options={{ href: null }} />
    </Tabs>
  );
}
