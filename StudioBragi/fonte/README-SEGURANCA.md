# Studio Bragi · configuração e publicação

Guarde `fonte/` em armazenamento privado. Publique apenas o conteúdo de `site/` na raiz da hospedagem de `studiobragi.com.br`. Mantenha o ZIP completo fora do repositório público.

## Ativar o login

1. Use uma conta Google dedicada ao projeto, com verificação em duas etapas. No Google Cloud Console, configure a tela de consentimento do OAuth, o nome do produto e o e-mail de suporte.
2. Crie um cliente OAuth do tipo **Aplicativo da Web**. Em **Origens JavaScript autorizadas**, adicione `https://studiobragi.com.br` e `https://www.studiobragi.com.br`. Para o produto aberto, configure o público externo e disponibilize o aplicativo aos usuários previstos. [Configuração do Google Identity Services](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)
3. O Client ID público está configurado no atributo `data-client_id` em `src/static/master.html`. Qualquer segredo de cliente deve permanecer fora dos arquivos do site.

## Configurar a planilha

1. Na conta dedicada, crie uma planilha. Em **Compartilhar**, mantenha o acesso geral **Restrito** e conceda acesso somente aos e-mails específicos da equipe autorizada. Nunca selecione “qualquer pessoa com o link” para a planilha.
2. Na planilha, abra **Extensões → Apps Script**, cole o conteúdo de `apps-script/Code.gs` e execute `configurarAcessos` uma vez no editor. Autorize o acesso. Essa função cria a aba **Acessos**, escreve o cabeçalho em uma aba vazia e guarda o ID da planilha nas propriedades privadas do script. Para uma aba existente com dados, confira a ordem **Data, Nome, E-mail, Ação, Sessão**. O manipulador web usa `openById`, pois a planilha ativa pertence ao contexto do editor. [Contextos de execução do Apps Script](https://developers.google.com/apps-script/guides/bound#special_methods)
3. Em **Implantar → Nova implantação → App da Web**, execute como a conta proprietária e permita que visitantes enviem o POST sem autorização individual no Apps Script. Essa permissão pertence ao endpoint de registro. A planilha continua com compartilhamento restrito. Copie a URL de implantação terminada em `/exec`. [Implantação de apps da Web](https://developers.google.com/apps-script/guides/web#deploy_a_script_as_a_web_app)
4. A URL de implantação está configurada em `LOG_URL`, em `src/master.src.js`. Depois de alterar o script, atualize a implantação para a nova versão. Cada login envia um registro com o código curto exibido na tela. A coluna Data registra o horário UTC em ISO 8601.

## Gerar e publicar

Para abrir a prévia local, execute `npm run dev` nesta pasta e abra a URL indicada no terminal. A página inicial está em `/index.html`; `/previa.html` abre a sessão demonstrativa local. O servidor vincula somente ao loopback. Depois de editar, reconstrua e reinicie a prévia.

Com Node.js 22 ou 24 e npm, abra um terminal em `fonte/` e execute:

```sh
npm ci
node build/build.mjs
```

O comando também está disponível como `npm run build`. O build lê os dois programas em `src/`, ofusca com `javascript-obfuscator` e copia de `src/static/` somente os arquivos de publicação. A ordem e os identificadores da ofuscação podem variar entre builds. Evite pós-processar os scripts gerados com formatadores ou minificadores, pois `selfDefending` está habilitado.

Aponte o domínio e o alias `www` para a hospedagem e habilite HTTPS. O `CNAME` entregue declara `studiobragi.com.br`. A lista privada admite `localhost` para desenvolvimento com os fontes. O build remove a exceção de todas as guardas distribuídas. Abrir o HTML de produção como arquivo local também aciona o bloqueio.

Após a publicação, abra o Master em um perfil sem sessão, entre com Google e confira a nova linha na aba Acessos, inclusive o código que aparece na tela. O POST usa `no-cors`, então o navegador recebe uma resposta opaca. A confirmação de gravação é a linha na planilha. Confira também `/robots.txt`, o metadado `robots` no Master e a política em `/privacidade.html`.

## O que as proteções cobrem

- O Master inicia o processamento após o login ou a recuperação de uma sessão local. O token é decodificado no navegador, incluindo nomes em UTF-8. Uma pessoa com controle do navegador pode forjar esse registro. Esse grau de confiança atende ao registro de acesso do produto gratuito. O endpoint público também pode receber eventos forjados.
- A proteção de domínio e iframe, a ofuscação, as guardas de interface e o aviso aos robôs aumentam o esforço de cópia. O navegador do visitante recebe o código executável. O desfoque diante de uma grande diferença entre dimensões da janela é uma heurística reversível.
- A marca visual usa nome e código. Remoção do elemento aciona o observador e ocultação simples é verificada periodicamente. O código da sessão fica também no campo `ICMT` do WAV masterizado, no formato `STUDIO_BRAGI_V5:<código>|<data UTC>`. Compare esse campo com a coluna Sessão. O código curto é aleatório e pode se repetir, e metadados podem ser editados ou removidos.
- A portadora original de 19,4 kHz é um seno fixo habilitado no WAV masterizado a partir de 44,1 kHz. Ela é igual para todas as sessões. A associação individual depende do campo `ICMT`. O take bruto conserva a exportação original sem marca. Identificar cada sessão pelo som exigiria alterar as amostras.
- Os cálculos de áudio foram recuperados do anexo com nomes de funções legíveis. Diretivas nos laços mais custosos evitam o custo de transformações repetidas a cada amostra. A configuração geral de ofuscação é a da especificação.
- O contato para exclusão é o WhatsApp já divulgado pelo Studio na página inicial. Localize os registros pelo e-mail confirmado e remova as linhas correspondentes. A sessão mantida no dispositivo é apagada ao limpar os dados do site.

## Verificação de áudio

No Chrome, duas entradas sintéticas de três segundos passaram pelos mesmos controles do anexo, do fonte privado e do build distribuído. A segunda usou análise automática, alteração para 108 BPM e transposição de dois semitons. A comparação abrangeu todos os bytes do bloco PCM de 24 bits baixado pelo botão da interface. O cabeçalho de metadados varia com a sessão e o horário.

| Entrada | LUFS-I no Master | True peak estimado pelo Master | SHA-256 do PCM nas três versões |
| --- | ---: | ---: | --- |
| Mono, 44,1 kHz | −18,3 | −8,5 dBTP | `24215e80d4f98cadcce0fcf3955c18b62ebb3467ffab25bb2c3a35c7de400eb0` |
| Estéreo, 48 kHz, com WSOLA | −13,6 | −3,8 dBTP | `de9f2c9fe149b8fc131a2daa6f058e46c898accbc3a73c2c8e03f7ae9899965a` |
