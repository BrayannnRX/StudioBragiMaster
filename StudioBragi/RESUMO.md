# Studio Bragi — Master

- O Client ID do Google em `site/master.html`, no atributo `data-client_id`, coincide integralmente com o valor fornecido.
- A URL completa do Apps Script coincide com o valor fornecido em `fonte/src/master.src.js` e em `site/master.protected.js`. A busca literal por `script.google.com` no bundle encontrou o domínio.
- O comando `node build/build.mjs` terminou sem erros. O teste no Chrome interceptou localmente o POST do login enviado pelo código à URL configurada. A autenticação com conta Google e a gravação na planilha real continuam sem teste de produção.
- As duas faixas de regressão produziram PCM, LUFS e true peak idênticos no original e no novo build, inclusive no teste com WSOLA.
- A raiz contém `fonte/`, `site/`, este resumo e o `.gitignore` com as quatro regras solicitadas. O CNAME contém `studiobragi.com.br`. Nenhum placeholder de configuração pendente.
- Git preparou 18 arquivos de `site/` e os dois arquivos da raiz. A regra `fonte/` foi confirmada por `git check-ignore`, e `git ls-files -- fonte/` retornou vazio.

- Interface responsiva validada no Chrome, Edge, Firefox e WebKit de teste. Prévia pelo comando `npm run dev` em `fonte/`.

## Saída completa de `git status`

```text
On branch master

No commits yet

Changes to be committed:
  (use "git rm --cached <file>..." to unstage)
	new file:   .gitignore
	new file:   RESUMO.md
	new file:   site/CNAME
	new file:   site/assets/cigano.webp
	new file:   site/assets/emblema-bragi.webp
	new file:   site/assets/joyce.webp
	new file:   site/assets/kanui.webp
	new file:   site/assets/kindao.webp
	new file:   site/assets/letreiro-bragi-480.webp
	new file:   site/assets/letreiro-bragi-960.webp
	new file:   site/assets/letreiro-bragi.webp
	new file:   site/assets/michael.webp
	new file:   site/assets/nuylly.webp
	new file:   site/index.html
	new file:   site/index.protected.js
	new file:   site/interface-guard.js
	new file:   site/master.html
	new file:   site/master.protected.js
	new file:   site/privacidade.html
	new file:   site/robots.txt

```
