const core=globalThis.MiEstudioAccountSync;

async function firebaseClient(config){
  const base='https://www.gstatic.com/firebasejs/13.4.0/';
  const [app,auth,db]=await Promise.all([
    import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')
  ]);
  const client=app.initializeApp(config,'mi-estudio-cuenta');
  return {auth,db,session:auth.getAuth(client),database:db.getFirestore(client)};
}

const errors={
  'auth/email-already-in-use':'Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.',
  'auth/weak-password':'Elige una contraseña que cumpla los requisitos de longitud.',
  'auth/invalid-email':'Revisa la dirección de correo.',
  'auth/invalid-credential':'Revisa el correo y la contraseña de Mi Estudio.',
  'auth/user-disabled':'La cuenta está desactivada.',
  'auth/popup-blocked':'Permite la ventana de Google o usa correo y contraseña.',
  'auth/popup-closed-by-user':'Se cerró la ventana de Google.',
  'auth/unauthorized-domain':'Google todavía necesita autorizar el dominio de Mi Estudio.',
  'auth/account-exists-with-different-credential':'Accede con el método que utilizaste para registrar ese correo.',
  'auth/too-many-requests':'Espera un momento antes de volver a intentarlo.',
  'auth/network-request-failed':'Comprueba tu conexión e inténtalo de nuevo.',
  'permission-denied':'La cuenta no puede acceder a la sincronización. Verifica tu correo y vuelve a entrar.',
  'unavailable':'La sincronización se reanudará al volver a tener conexión.'
};

export function mountAccount({store,capture,apply,connect=firebaseClient}){
  const byId=id=>document.getElementById(id);
  const status=byId('accountStatus'), form=byId('accountForm'), tools=byId('accountSession');
  let client,user,baseline=core.capture(),timer,running=false,enabled=false,suspended=false;
  const show=message=>{status.textContent=message;};
  const eligible=()=>Boolean(user?.emailVerified&&enabled&&!suspended);
  const baselineKey=()=>`accountBaseline_${user.uid}`;
  const setControls=()=>{
    const active=!!user;
    form.hidden=active;
    tools.hidden=!active;
    byId('accountEmail').textContent=user?.email||'';
    byId('accountVerify').hidden=!active||user.emailVerified;
    byId('accountResend').hidden=!active||user.emailVerified;
    byId('accountEnable').hidden=!active||!user.emailVerified||enabled;
    byId('accountSyncNow').hidden=!eligible();
    byId('accountDisable').hidden=!enabled;
  };
  const fail=error=>show(errors[error.code]||(error.code==='sync/too-large'?error.message:'No se pudo completar la operación. Inténtalo de nuevo.'));
  function queue(force=false){
    clearTimeout(timer);
    if(!eligible()||document.hidden||(!force&&core.same(baseline,capture())))return;
    timer=setTimeout(synchronize,900);
  }
  async function synchronize(){
    if(!eligible()||running)return;
    const current=user.uid;
    const draft=capture(),previous=baseline;
    running=true;
    try{
      const {db,database}=client;
      const documentRef=db.doc(database,'miEstudioSync',current);
      const confirmed=await db.runTransaction(database,async transaction=>{
        const snap=await transaction.get(documentRef);
        const remote=snap.exists()?core.parse(snap.data().state):core.capture();
        const next=core.merge(remote,previous,draft);
        if(!core.same(remote,next))transaction.set(documentRef,{state:core.serialize(next),updatedAt:db.serverTimestamp()});
        return next;
      });
      if(user?.uid!==current||!eligible())return;
      const local=core.merge(confirmed,draft,capture());
      if(!store.set(baselineKey(),confirmed))throw Error('Local storage full');
      baseline=confirmed;
      apply(local);
      show('Sincronizado a las '+new Intl.DateTimeFormat('es-ES',{hour:'2-digit',minute:'2-digit'}).format(new Date())+'.');
      queue();
    }catch(error){if(user?.uid===current&&eligible())fail(error);}
    finally{running=false;if(eligible()&&user.uid!==current)queue(true);}
  }
  function setUser(next){
    clearTimeout(timer);
    user=next;
    enabled=!!next&&store.get('accountSyncUid','')===next.uid;
    baseline=next?store.get(baselineKey(),core.capture()):core.capture();
    setControls();
    if(!next)show('Inicia sesión con la misma cuenta en todos tus dispositivos.');
    else if(!next.emailVerified)show('Verifica el correo con el enlace de registro o solicita otro.');
    else if(enabled){show('Buscando cambios de tus dispositivos…');queue(true);}
    else show('Activa la sincronización para combinar la lista actual con las tareas de tu cuenta.');
  }
  async function signOut(){
    suspended=true;
    clearTimeout(timer);
    try{if(client)await client.auth.signOut(client.session);}
    finally{suspended=false;setControls();}
  }
  async function init(){
    try{
      const result=await fetch('account-config.json',{cache:'no-store'});
      if(!result.ok)throw Error('Config unavailable');
      const {firebase}=await result.json();
      if(!firebase?.apiKey||!firebase.authDomain||!firebase.projectId||!firebase.appId){
        show('Inicio de sesión pendiente de conectar. Puedes pasar las tareas con el QR de abajo.');
        return;
      }
      client=await connect(firebase);
      const {auth,session}=client;
      auth.onAuthStateChanged(session,setUser,fail);
      document.addEventListener('visibilitychange',()=>queue(true));
      window.addEventListener('online',()=>queue(true));
      window.setInterval(()=>queue(true),90000);
      const action=fn=>async event=>{
        event.preventDefault();
        const button=event.submitter||event.currentTarget;
        button.disabled=true;
        try{await fn(event);}
        catch(error){fail(error);}
        finally{button.disabled=false;}
      };
      byId('accountGoogle').onclick=action(()=>auth.signInWithPopup(session,new auth.GoogleAuthProvider()));
      form.onsubmit=action(async event=>{
        const email=byId('accountUser').value.trim(),input=byId('accountPassword'),password=input.value;
        input.value='';
        if(event.submitter?.id==='accountRegister'){
          if(password.length<8){show('Crea una contraseña de al menos ocho caracteres.');return;}
          const credential=await auth.createUserWithEmailAndPassword(session,email,password);
          await auth.sendEmailVerification(credential.user);
          show('Te hemos enviado un enlace para verificar tu correo.');
        }else await auth.signInWithEmailAndPassword(session,email,password);
      });
      byId('accountReset').onclick=action(async()=>{
        const email=byId('accountUser');
        if(!email.reportValidity())return;
        try{await auth.sendPasswordResetEmail(session,email.value.trim());}
        catch(error){if(error.code!=='auth/user-not-found')throw error;}
        show('Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.');
      });
      byId('accountVerify').onclick=action(async()=>{
        await auth.reload(user);
        await auth.getIdToken(user,true);
        setUser(session.currentUser);
      });
      byId('accountResend').onclick=action(async()=>{await auth.sendEmailVerification(user);show('Te hemos enviado otro enlace de verificación.');});
      byId('accountEnable').onclick=()=>{
        if(!user?.emailVerified)return;
        if(!store.set('accountSyncUid',user.uid)){show('No se pudo guardar la preferencia en este navegador.');return;}
        enabled=true;
        setControls();
        show('Sincronizando tus tareas…');
        queue(true);
      };
      byId('accountDisable').onclick=()=>{
        enabled=false;
        store.del('accountSyncUid');
        clearTimeout(timer);
        setControls();
        show('Sincronización pausada en este dispositivo.');
      };
      byId('accountSyncNow').onclick=()=>{show('Sincronizando tus tareas…');void synchronize();};
      byId('accountSignOut').onclick=action(signOut);
    }catch{show('No se pudo cargar el inicio de sesión. Puedes seguir utilizando las tareas locales.');}
  }
  void init();
  return {queue,signOut};
}
