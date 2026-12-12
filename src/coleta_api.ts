import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function execColetaApi(): Promise<void> {
  console.log('[coleta_api] Ainda não implementado (Passo 3).');
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execColetaApi().catch((erro: unknown) => {
    console.error('Erro na coleta por API:', erro);
    process.exitCode = 1;
  });
}
