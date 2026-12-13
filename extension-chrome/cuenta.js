(() => {
  const $ = id => document.getElementById(id), G = globalThis.MiEstudioGoogle;
  const msg = t => { $('accMsg').textContent = t; };
  async function render() {
    const u = await G.user().catch(() => null);
    $('accOut').hidden = !!u; $('accIn').hidden = !u; $('accIn').style.display = u ? 'flex' : 'none';
    if (u) { $('accAvatar').src = u.picture || 'icon-128.png'; $('accName').textContent = u.name || 'Usuario'; $('accMail').textContent = u.email; }
  }
  $('accLogin').onclick = async () => {
    try {
      msg('Conectando con Google...');
      const r = await G.login();
      if (r.remoteExists && confirm('Hay una configuración guardada en tu Drive. ¿Quieres importarla? (Cancelar = empezar de nuevo con la configuración de este dispositivo)')) { await G.pull(); msg('Configuración importada.'); }
      else { await G.push(); msg('Sesión iniciada y configuración guardada en tu Drive.'); }
    } catch (e) { msg('No se pudo iniciar sesión: ' + e.message); }
    render();
  };
  $('accSync').onclick = async () => { try { msg('Sincronizando...'); await G.push(); msg('Sincronizado ' + new Date().toLocaleTimeString('es-ES')); } catch (e) { msg('Error al sincronizar: ' + e.message); } };
  $('accLogout').onclick = async () => { await G.logout(); msg('Sesión cerrada.'); render(); };
  G.watch(); render();
})();
