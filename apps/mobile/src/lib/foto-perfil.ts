import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

export type OrigemFoto = 'galeria' | 'camera';

export type ResultadoFoto =
  | { ok: true; base64: string }
  | { ok: false; motivo: 'cancelado' | 'sem-permissao' };

/** A API aceita até 70 KB; 400 px em JPEG 0,7 fica bem abaixo disso. */
const LADO = 400;

/**
 * Abre a galeria ou a câmera, deixa a pessoa recortar em quadrado e devolve a
 * foto reduzida em base64. Reduzir aqui é o que faz caber no limite da API:
 * a foto da câmera sai com vários MB.
 */
export async function escolherFoto(origem: OrigemFoto): Promise<ResultadoFoto> {
  const permissao =
    origem === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permissao.granted) return { ok: false, motivo: 'sem-permissao' };

  const opcoes: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  };
  const escolha =
    origem === 'camera'
      ? await ImagePicker.launchCameraAsync(opcoes)
      : await ImagePicker.launchImageLibraryAsync(opcoes);
  if (escolha.canceled || !escolha.assets[0]) return { ok: false, motivo: 'cancelado' };

  const contexto = ImageManipulator.manipulate(escolha.assets[0].uri);
  contexto.resize({ width: LADO, height: LADO });
  const imagem = await contexto.renderAsync();
  const salva = await imagem.saveAsync({ base64: true, compress: 0.7, format: SaveFormat.JPEG });
  if (!salva.base64) return { ok: false, motivo: 'cancelado' };
  return { ok: true, base64: salva.base64 };
}
