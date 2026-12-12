import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, {
  type Database,
  type SqlJsStatic,
  type SqlValue,
} from 'sql.js';
import type {
  CodigoIndicador,
  Cotacao,
  FrequenciaIndicador,
  IndicadorMetadata,
  UnidadeIndicador,
} from './types.js';

// path.resolve garante caminho portável entre Linux, macOS e Windows
export const CAMINHO_BANCO_PADRAO = path.resolve(
  process.cwd(),
  'data',
  'indicadores.db',
);

const CODIGOS_INDICADOR_VALIDOS: ReadonlySet<string> = new Set<CodigoIndicador>([
  'CDI',
  'IPCA',
  'IMA-B',
  'IBOV',
]);

const FREQUENCIAS_VALIDAS: ReadonlySet<string> = new Set<FrequenciaIndicador>([
  'diaria',
  'mensal',
]);

const UNIDADES_VALIDAS: ReadonlySet<string> = new Set<UnidadeIndicador>([
  'taxa_percentual',
  'indice_pontos',
]);

// Formato ISO 8601 simplificado YYYY-MM-DD (ano-mês-dia) para validação de datas
const REGEX_DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

// Chave primaria composta + ON CONFLICT DO UPDATE garante que cotações duplicadas
// (mesmo indicador e mesma data) sobrescrevam o valor existente
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS indicadores (
  codigo TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  frequencia TEXT NOT NULL CHECK (frequencia IN ('diaria', 'mensal')),
  unidade TEXT NOT NULL CHECK (unidade IN ('taxa_percentual', 'indice_pontos')),
  fonte TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cotacoes (
  indicador_codigo TEXT NOT NULL,
  data TEXT NOT NULL,
  valor REAL NOT NULL,
  PRIMARY KEY (indicador_codigo, data),
  FOREIGN KEY (indicador_codigo) REFERENCES indicadores(codigo) ON DELETE CASCADE
);
`;

// Cache do módulo WASM para evitar recarregamento ao abrir múltiplas conexões (ex.: pipeline e testes)
let promessaSqlJs: Promise<SqlJsStatic> | null = null;

// Lazy Singleton: inicializa o módulo WASM apenas na primeira chamada e reutiliza a mesma instância depois
function obterSqlJs(): Promise<SqlJsStatic> {
  if (promessaSqlJs === null) {
    promessaSqlJs = initSqlJs();
  }
  return promessaSqlJs;
}

function extrairMensagemErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function isCodigoIndicador(valor: unknown): valor is CodigoIndicador {
  return typeof valor === 'string' && CODIGOS_INDICADOR_VALIDOS.has(valor);
}

function isFrequenciaIndicador(valor: unknown): valor is FrequenciaIndicador {
  return typeof valor === 'string' && FREQUENCIAS_VALIDAS.has(valor);
}

function isUnidadeIndicador(valor: unknown): valor is UnidadeIndicador {
  return typeof valor === 'string' && UNIDADES_VALIDAS.has(valor);
}

function validarDataIso(data: string, contexto: string): void {
  const match = REGEX_DATA_ISO.exec(data);
  if (match === null) {
    throw new Error(
      `Data inválida em ${contexto}: "${data}". Esperado formato ISO YYYY-MM-DD.`,
    );
  }

  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);

  // Usa Date.UTC para validar o calendário sem interferência de fuso horário local (ex.: rejeitar 2024-02-30)
  const dataUtc = new Date(Date.UTC(ano, mes - 1, dia));
  const calendarioValido =
    dataUtc.getUTCFullYear() === ano &&
    dataUtc.getUTCMonth() === mes - 1 &&
    dataUtc.getUTCDate() === dia;

  if (!calendarioValido) {
    throw new Error(`Data inexistente no calendário em ${contexto}: "${data}".`);
  }
}

function validarValorNumerico(valor: number, contexto: string): void {
  if (!Number.isFinite(valor)) {
    throw new Error(
      `Valor numérico inválido em ${contexto}: ${String(valor)} (esperado número finito).`,
    );
  }
}

// Converte uma linha retornada pelo SQLite em um objeto Cotacao, validando os tipos de dados
function converterLinhaCotacao(linha: Record<string, SqlValue>): Cotacao {
  const data = linha['data'];
  const valor = linha['valor'];

  if (typeof data !== 'string' || typeof valor !== 'number' || !Number.isFinite(valor)) {
    throw new Error(
      `Registro corrompido na tabela cotacoes: data=${String(data)}, valor=${String(valor)}.`,
    );
  }

  return { data, valor };
}

// Converte uma linha retornada pelo SQLite em um objeto IndicadorMetadata, validando os tipos de dados
function converterLinhaIndicador(linha: Record<string, SqlValue>): IndicadorMetadata {
  const codigo = linha['codigo'];
  const nome = linha['nome'];
  const frequencia = linha['frequencia'];
  const unidade = linha['unidade'];
  const fonte = linha['fonte'];
  const atualizadoEm = linha['atualizado_em'];

  if (
    !isCodigoIndicador(codigo) ||
    typeof nome !== 'string' ||
    !isFrequenciaIndicador(frequencia) ||
    !isUnidadeIndicador(unidade) ||
    typeof fonte !== 'string' ||
    typeof atualizadoEm !== 'string'
  ) {
    throw new Error(
      `Registro corrompido na tabela indicadores: codigo=${String(codigo)}.`,
    );
  }

  return {
    codigo,
    nome,
    frequencia,
    unidade,
    fonte,
    atualizadoEm,
  };
}

/**
 * Conexão com o banco SQLite local (`indicadores` e `cotacoes`) sobre `sql.js` (WASM).
 * Operações de escrita persistem automaticamente o binário `.db` em disco ao final.
 */
export class BancoIndicadores {
  readonly caminho: string;
  private readonly db: Database;
  private fechado = false;

  constructor(db: Database, caminho: string) {
    this.db = db;
    this.caminho = caminho;
  }

  private garantirAberto(): void {
    if (this.fechado) {
      throw new Error(
        `O banco de dados (${this.caminho}) já foi fechado e não pode mais ser consultado.`,
      );
    }
  }

  /**
   * Cadastra ou atualiza os metadados de um indicador (`ON CONFLICT(codigo) DO UPDATE`)
   * e persiste imediatamente o arquivo `.db` em disco.
   */
  salvarIndicador(meta: IndicadorMetadata): void {
    this.garantirAberto();

    const stmt = this.db.prepare(`
      INSERT INTO indicadores (codigo, nome, frequencia, unidade, fonte, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome,
        frequencia = excluded.frequencia,
        unidade = excluded.unidade,
        fonte = excluded.fonte,
        atualizado_em = excluded.atualizado_em
    `);

    try {
      stmt.run([
        meta.codigo,
        meta.nome,
        meta.frequencia,
        meta.unidade,
        meta.fonte,
        meta.atualizadoEm,
      ]);
    } finally {
      stmt.free();
    }

    this.persistir();
  }

  /**
   * Grava um lote de cotações brutas em transação atômica com UPSERT idempotente
   * (`ON CONFLICT(indicador_codigo, data) DO UPDATE`). Valida datas (`YYYY-MM-DD`) e
   * números finitos antes de iniciar a transação e persiste o `.db` em disco no `COMMIT`.
   */
  salvarCotacoes(codigo: CodigoIndicador, cotacoes: readonly Cotacao[]): number {
    this.garantirAberto();

    if (cotacoes.length === 0) {
      return 0;
    }

    // Valida todo o lote antes de abrir a transação para falhar cedo em caso de dado malformado
    for (const cotacao of cotacoes) {
      validarDataIso(cotacao.data, `cotação de ${codigo}`);
      validarValorNumerico(cotacao.valor, `cotação de ${codigo} em ${cotacao.data}`);
    }

    // Transação garante atomicidade do lote e evita custo de commit linha a linha no SQLite
    this.db.run('BEGIN TRANSACTION');
    try {
      const stmt = this.db.prepare(`
        INSERT INTO cotacoes (indicador_codigo, data, valor)
        VALUES (?, ?, ?)
        ON CONFLICT(indicador_codigo, data) DO UPDATE SET
          valor = excluded.valor
      `);

      try {
        for (const cotacao of cotacoes) {
          stmt.run([codigo, cotacao.data, cotacao.valor]);
        }
      } finally {
        stmt.free();
      }

      // Commit após todas as inserções/atualizações do lote, caso contrário o SQLite reverte a transação inteira
      this.db.run('COMMIT');
    } catch (erro: unknown) {
      try {
        this.db.run('ROLLBACK');
      } catch {
        // Ignora erro secundário se a transação já tiver sido revertida pelo SQLite
      }
      throw new Error(
        `Falha ao salvar ${cotacoes.length} cotações de ${codigo}: ${extrairMensagemErro(erro)}`,
      );
    }

    this.persistir();
    return cotacoes.length;
  }

  /**
   * Lista os metadados de todos os indicadores cadastrados em ordem alfabética de `codigo`.
   */
  buscarIndicadores(): IndicadorMetadata[] {
    this.garantirAberto();

    const stmt = this.db.prepare(`
      SELECT codigo, nome, frequencia, unidade, fonte, atualizado_em
      FROM indicadores
      ORDER BY codigo ASC
    `);

    const indicadores: IndicadorMetadata[] = [];
    try {
      while (stmt.step()) {
        indicadores.push(converterLinhaIndicador(stmt.getAsObject()));
      }
    } finally {
      stmt.free();
    }

    return indicadores;
  }

  /**
   * Retorna a série histórica de um indicador ordenada cronologicamente (`data ASC`),
   * nos valores crus armazenados no banco. Os filtros `dataInicio` e `dataFim` são inclusivos (`YYYY-MM-DD`).
   */
  buscarCotacoes(
    codigo: CodigoIndicador,
    dataInicio?: string,
    dataFim?: string,
  ): Cotacao[] {
    this.garantirAberto();

    const condicoes: string[] = ['indicador_codigo = ?'];
    const parametros: SqlValue[] = [codigo];

    if (dataInicio !== undefined) {
      validarDataIso(dataInicio, `filtro dataInicio de ${codigo}`);
      condicoes.push('data >= ?');
      parametros.push(dataInicio);
    }

    if (dataFim !== undefined) {
      validarDataIso(dataFim, `filtro dataFim de ${codigo}`);
      condicoes.push('data <= ?');
      parametros.push(dataFim);
    }

    const sql = `
      SELECT data, valor
      FROM cotacoes
      WHERE ${condicoes.join(' AND ')}
      ORDER BY data ASC
    `;

    const stmt = this.db.prepare(sql);
    const cotacoes: Cotacao[] = [];

    try {
      stmt.bind(parametros);
      while (stmt.step()) {
        cotacoes.push(converterLinhaCotacao(stmt.getAsObject()));
      }
    } finally {
      stmt.free();
    }

    return cotacoes;
  }

  /**
   * Retorna a maior data (`YYYY-MM-DD`) gravada para o indicador, ou `null` se a série
   * ainda estiver vazia. Usado pelas etapas de coleta para atualização incremental.
   */
  buscarUltimaData(codigo: CodigoIndicador): string | null {
    this.garantirAberto();

    const stmt = this.db.prepare(`
      SELECT MAX(data) AS ultima_data
      FROM cotacoes
      WHERE indicador_codigo = ?
    `);

    try {
      stmt.bind([codigo]);
      if (!stmt.step()) {
        return null;
      }

      const linha = stmt.getAsObject();
      const ultimaData = linha['ultima_data'];
      if (ultimaData === null || ultimaData === undefined) {
        return null;
      }
      if (typeof ultimaData !== 'string') {
        throw new Error(
          `Valor inesperado em MAX(data) para ${codigo}: ${String(ultimaData)}.`,
        );
      }

      return ultimaData;
    } finally {
      stmt.free();
    }
  }

  /**
   * Retorna o total de registros em `cotacoes` (filtrado por indicador quando `codigo` é informado).
   */
  contarCotacoes(codigo?: CodigoIndicador): number {
    this.garantirAberto();

    const sql =
      codigo !== undefined
        ? 'SELECT COUNT(*) AS total FROM cotacoes WHERE indicador_codigo = ?'
        : 'SELECT COUNT(*) AS total FROM cotacoes';

    const stmt = this.db.prepare(sql);

    try {
      if (codigo !== undefined) {
        stmt.bind([codigo]);
      }

      if (!stmt.step()) {
        return 0;
      }

      const linha = stmt.getAsObject();
      const total = linha['total'];
      if (typeof total !== 'number' || !Number.isInteger(total)) {
        throw new Error(`Contagem inválida retornada pelo SQLite: ${String(total)}.`);
      }

      return total;
    } finally {
      stmt.free();
    }
  }

  /**
   * Exporta o estado atual em memória do `sql.js` e sobrescreve o arquivo `.db` em disco,
   * criando o diretório pai automaticamente se necessário.
   */
  persistir(): void {
    this.garantirAberto();

    // Garante que a pasta de destino exista mesmo após git clone limpo (Git não versiona pastas vazias)
    fs.mkdirSync(path.dirname(this.caminho), { recursive: true });

    // sql.js opera em memória (WASM), então exportamos o binário SQLite padrão para o arquivo .db
    const conteudoBinario = this.db.export();
    fs.writeFileSync(this.caminho, Buffer.from(conteudoBinario));
  }

  /**
   * Libera a memória WASM da instância SQLite. Idempotente (pode ser chamado mais de uma vez).
   */
  fechar(): void {
    if (this.fechado) {
      return;
    }

    this.db.close();
    this.fechado = true;
  }
}

/**
 * Abre um banco SQLite existente ou cria um novo em `caminho` (padrão: `data/indicadores.db`),
 * habilita `PRAGMA foreign_keys = ON` e garante o schema (`indicadores` e `cotacoes`).
 */
export async function abrirBanco(
  caminho: string = CAMINHO_BANCO_PADRAO,
): Promise<BancoIndicadores> {
  const caminhoResolvido = path.resolve(caminho);
  const SQL = await obterSqlJs();

  fs.mkdirSync(path.dirname(caminhoResolvido), { recursive: true });

  const arquivoExiste = fs.existsSync(caminhoResolvido);
  const db = arquivoExiste
    ? new SQL.Database(fs.readFileSync(caminhoResolvido))
    : new SQL.Database();

  try {
    // No SQLite, chaves estrangeiras vêm desabilitadas por conexão e precisam ser ativadas explicitamente
    db.run('PRAGMA foreign_keys = ON;');
    db.run(SCHEMA_SQL);
  } catch (erro: unknown) {
    db.close();
    throw new Error(
      `Falha ao inicializar o schema SQLite em ${caminhoResolvido}: ${extrairMensagemErro(erro)}`,
    );
  }

  const banco = new BancoIndicadores(db, caminhoResolvido);

  if (!arquivoExiste) {
    banco.persistir();
  }

  return banco;
}
