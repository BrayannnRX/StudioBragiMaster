import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import obfuscator from 'javascript-obfuscator';
import config from './obfuscate.config.js';

const fonte = fileURLToPath(new URL('../', import.meta.url));
const site = path.resolve(fonte, '../site');
const estaticos = path.join(fonte, 'src', 'static');
const arquivos = new Map();
for (const nome of ['index.html', 'master.html', 'privacidade.html', 'robots.txt', 'CNAME', 'interface-guard.js']) {
  arquivos.set(nome, await readFile(path.join(estaticos, nome)));
}
for (const item of await readdir(path.join(estaticos, 'assets'), { withFileTypes: true })) {
  if (item.isFile() && /^[\w-]+\.webp$/.test(item.name)) {
    arquivos.set('assets/' + item.name, await readFile(path.join(estaticos, 'assets', item.name)));
  }
}
for (const nome of ['index', 'master']) {
  const js = await readFile(path.join(fonte, 'src', nome + '.src.js'), 'utf8');
  // A exceção localhost serve apenas para executar o fonte privado.
  const somenteProducao = js.replaceAll(
    "['studiobragi.com.br', 'www.studiobragi.com.br', 'localhost']",
    "['studiobragi.com.br', 'www.studiobragi.com.br']"
  );
  arquivos.set(nome + '.protected.js', obfuscator.obfuscate(somenteProducao, config).getObfuscatedCode());
}

// Interromper antes da escrita se houver conteúdo inesperado na pasta de publicação.
async function verificarPasta(pasta, prefixo = '') {
  for (const item of await readdir(pasta, { withFileTypes: true })) {
    const nome = prefixo + item.name;
    if (item.isDirectory() && nome === 'assets') {
      await verificarPasta(path.join(pasta, item.name), 'assets/');
    } else if (!item.isFile() || !arquivos.has(nome)) {
      throw new Error('Revise o arquivo inesperado em site/: ' + nome);
    }
  }
}
await mkdir(site, { recursive: true });
await verificarPasta(site);
await mkdir(path.join(site, 'assets'), { recursive: true });
for (const [nome, dados] of arquivos) await writeFile(path.join(site, nome), dados);
console.log('Publicação gerada em', site);
