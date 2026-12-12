import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function execAnalise(): Promise<void> {
  console.log('[analise] Ainda não implementado (Passo 5).');
}

// Permite rodar o módulo isoladamente (npm run analise) ou importado pelo orquestrador (src/index.ts)
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execAnalise().catch((erro: unknown) => {
    console.error('Erro na análise financeira:', erro);
    process.exitCode = 1;
  });
}
