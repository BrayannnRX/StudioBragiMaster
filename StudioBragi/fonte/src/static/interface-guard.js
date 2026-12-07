(()=>{'use strict';const controls='input,textarea,select,button,a,label,canvas,audio,video,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="button"],[data-allow-copy]';const exempt=e=>e instanceof Element&&!!e.closest(controls);document.addEventListener('contextmenu',e=>{if(!exempt(e.target))e.preventDefault()});document.addEventListener('keydown',e=>{if(e.defaultPrevented||e.isComposing)return;const k=e.key.toLowerCase();if(k==='f12'||(e.ctrlKey&&!e.altKey&&((e.shiftKey&&['i','j','c'].includes(k))||(!e.shiftKey&&k==='u'))))e.preventDefault()});document.addEventListener('selectstart',e=>{if(!exempt(e.target))e.preventDefault()});document.addEventListener('copy',e=>{const s=getSelection();if(!exempt(e.target)&&!(s&&exempt(s.anchorNode?.parentElement)))e.preventDefault()});})();

document.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (e.ctrlKey && (k === 's' || k === 'p')) e.preventDefault();
});

// Comparar dimensões na mesma escala e ignorar zoom, telas pequenas e teclado virtual.
(() => {
  const escalaInicial = devicePixelRatio;
  function atualizar() {
    const desktop = matchMedia('(pointer:fine) and (min-width: 800px)').matches;
    const escalaVisual = window.visualViewport?.scale ?? 1;
    const desvio = devicePixelRatio !== escalaInicial || Math.abs(escalaVisual - 1) > 0.02;
    const painelLateral = outerWidth - innerWidth > 520 && outerHeight - innerHeight < 240;
    const painelInferior = outerHeight - innerHeight > 560 && outerWidth - innerWidth < 120;
    document.documentElement.classList.toggle('bragi-painel', desktop && !desvio && (painelLateral || painelInferior));
  }
  addEventListener('resize', atualizar, { passive: true });
  atualizar();
})();
