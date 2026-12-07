// Executar uma vez no editor aberto pela própria planilha.
function configurarAcessos() {
  const planilha = SpreadsheetApp.getActiveSpreadsheet();
  const aba = planilha.getSheetByName('Acessos') || planilha.insertSheet('Acessos');
  if (aba.getLastRow() === 0) {
    aba.appendRow(['Data', 'Nome', 'E-mail', 'Ação', 'Sessão']);
  }
  PropertiesService.getScriptProperties().setProperty('PLANILHA_ID', planilha.getId());
}
function limpar(v) {
  v = String(v == null ? '' : v).slice(0, 120);
  return v.replace(/^[=+@-]+/, '');
}
function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(5000);
    const d = JSON.parse(e.postData.contents);
    const id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
    const aba = SpreadsheetApp.openById(id).getSheetByName('Acessos');
    const faixa = aba.getRange(aba.getLastRow() + 1, 1, 1, 5);
    faixa.setNumberFormat('@');
    faixa.setValues([[new Date().toISOString(), limpar(d.nome),
      limpar(d.email), limpar(d.acao), limpar(d.sessao)]]);
    SpreadsheetApp.flush();
  } catch (err) {
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
  return ContentService.createTextOutput('ok');
}
