import path from 'node:path';

export const CAMINHO_BANCO_PADRAO = path.resolve(
  process.cwd(),
  'data',
  'indicadores.db',
);

export async function inicializarArmazenamento(): Promise<void> {
  console.log(`[armazenamento] Módulo pronto (caminho alvo: ${CAMINHO_BANCO_PADRAO})`);
}
