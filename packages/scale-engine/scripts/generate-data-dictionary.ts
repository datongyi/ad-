import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDataDictionaryMarkdown } from '../src/dictionary.js';
import { SCALE_DEFINITIONS } from '../src/definitions/index.js';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const defaultOutput = resolve(scriptDir, '../docs/data-dictionary.md');
const outputPath = process.argv[2] ? resolve(process.cwd(), process.argv[2]) : defaultOutput;

if (!outputPath.endsWith('.md')) {
  throw new Error(`输出文件须为 .md 路径: ${outputPath}`);
}

const markdown = generateDataDictionaryMarkdown();
// eslint-disable-next-line security/detect-non-literal-fs-filename -- CLI generator writes validated .md path
mkdirSync(dirname(outputPath), { recursive: true });
// eslint-disable-next-line security/detect-non-literal-fs-filename -- CLI generator writes validated .md path
writeFileSync(outputPath, markdown, 'utf8');

const totalFields = SCALE_DEFINITIONS.reduce((acc, def) => acc + def.items.length, 0);
console.log(
  `Generated data dictionary (${SCALE_DEFINITIONS.length} scales, ${totalFields} fields) -> ${outputPath}`,
);
