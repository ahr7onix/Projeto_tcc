import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Aviso com som na hora, gerado pelo próprio aparelho.
 *
 * O push do servidor não chega ao Expo Go (o Expo tirou isso no SDK 53) e,
 * com o app aberto, o canal ao vivo já entrega tudo antes do push. Então o
 * que chega por ele vira notificação local: aparece no topo da tela e na barra
 * de notificações, inclusive no Expo Go.
 */

const CANAL = 'avisos';
let preparado: Promise<boolean> | null = null;

async function preparar(): Promise<boolean> {
  const atual = await Notifications.getPermissionsAsync();
  let status = atual.status;
  if (status !== 'granted' && atual.canAskAgain) {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return false;

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, {
      name: 'Mensagens e avisos',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }
  return true;
}

export async function mostrarAviso(
  titulo: string,
  corpo: string,
  dados: Record<string, unknown> = {},
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    // Pede a permissão uma vez; se a pessoa negar, para de tentar.
    preparado ??= preparar();
    if (!(await preparado)) return;

    await Notifications.scheduleNotificationAsync({
      content: { title: titulo, body: corpo, sound: 'default', data: { origem: 'aviso', ...dados } },
      trigger: Platform.OS === 'android' ? { channelId: CANAL } : null,
    });
  } catch {
    // Sem aviso não é erro: a tela já recarregou o que mudou.
  }
}
