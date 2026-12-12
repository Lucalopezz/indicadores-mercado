import path from 'node:path';
import { fileURLToPath } from 'node:url';

export async function execColetaScraping(): Promise<void> {
  console.log('[coleta_scraping] Ainda não implementado (Passo 4).');
}

// Permite rodar o módulo isoladamente (npm run coleta:scraping) ou importado pelo orquestrador (src/index.ts)
const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  execColetaScraping().catch((erro: unknown) => {
    console.error('Erro na coleta por scraping:', erro);
    process.exitCode = 1;
  });
}
