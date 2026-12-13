import { execColetaApi } from "./coleta_api.js";
import { execColetaScraping } from "./coleta_scraping.js";
import { execAnalise } from "./analise.js";

async function main(): Promise<void> {
  console.log(
    "=== Pipeline de Indicadores Financeiros (Multiplica Capital) ===",
  );

  await execColetaApi();
  await execColetaScraping();
  await execAnalise();

  console.log("=== Pipeline concluído com sucesso ===");
}

main().catch((erro: unknown) => {
  console.error("Erro ao executar o pipeline:", erro);
  process.exitCode = 1;
});
