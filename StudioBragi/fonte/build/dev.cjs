const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const projeto = path.resolve(__dirname, '../..');
const site = path.join(projeto, 'site');
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.txt': 'text/plain' };
const arquivos = new Map();
function incluir(nome, dados) {
  arquivos.set('/' + nome, [tipos[path.extname(nome)], dados]);
}
for (const nome of ['index.html', 'master.html', 'privacidade.html', 'interface-guard.js', 'robots.txt']) {
  incluir(nome, fs.readFileSync(path.join(site, nome)));
}
for (const nome of fs.readdirSync(path.join(site, 'assets')).filter(n => n.endsWith('.webp'))) {
  incluir('assets/' + nome, fs.readFileSync(path.join(site, 'assets', nome)));
}
for (const nome of ['index', 'master']) {
  incluir(nome + '.protected.js', fs.readFileSync(path.join(projeto, 'fonte/src', nome + '.src.js')));
}
const demo = arquivos.get('/master.protected.js')[1].toString('utf8')
  .replace('const usuarioSalvo = lerUsuario();', "const usuarioSalvo = { nome: 'Teste local', codigo: 'DEMO01' };")
  .replace(/const LOG_URL = '[^']+';/, "const LOG_URL = '';");
incluir('master.demo.js', demo);
incluir('previa.html', arquivos.get('/master.html')[1].toString('utf8')
  .replace('<script src="https://accounts.google.com/gsi/client" async defer></script>', '')
  .replace('src="master.protected.js"', 'src="master.demo.js"'));
const servidor = http.createServer((req, res) => {
  if (req.headers.host !== 'localhost:' + servidor.address().port) {
    res.writeHead(403).end(); return;
  }
  const rota = req.url.split('?')[0];
  const arquivo = arquivos.get(rota === '/' ? '/index.html' : rota);
  if (!arquivo) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': arquivo[0], 'Cache-Control': 'no-store' }).end(arquivo[1]);
});
servidor.listen(Number(process.env.PORT || 0), '127.0.0.1', () => console.log('http://localhost:' + servidor.address().port + '/index.html'));
