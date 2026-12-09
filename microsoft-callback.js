(() => {
  'use strict';
  const address = location.href;
  history.replaceState(null, '', location.pathname);
  const status = document.getElementById('microsoftCallbackStatus');
  (async () => {
    try {
      await MiEstudioMicrosoft.complete({address, storage: sessionStorage});
      location.replace('./#microsoft');
    } catch (error) {
      status.textContent = error instanceof TypeError ? 'No se pudo contactar con Microsoft. Vuelve a Mi Estudio e inténtalo de nuevo.' : error.message;
    }
  })();
})();
