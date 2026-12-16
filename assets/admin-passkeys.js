const login = document.getElementById('passkey-login');
const loginStatus = document.getElementById('passkey-login-status');
const manage = document.getElementById('passkey-settings');
const form = document.getElementById('passkey-form');
const settingsStatus = document.getElementById('passkey-settings-status');
const list = document.getElementById('passkey-keys');

const decode = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
const encode = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function requestOptions(json, enrollment) {
  const method = enrollment ? 'parseCreationOptionsFromJSON' : 'parseRequestOptionsFromJSON';
  if (typeof PublicKeyCredential[method] === 'function') return PublicKeyCredential[method](json);
  const {challenge, user, excludeCredentials, allowCredentials, ...options} = json;
  return {
    ...options, challenge:decode(challenge),
    ...(user ? {user:{...user,id:decode(user.id)}} : {}),
    ...(excludeCredentials ? {excludeCredentials:excludeCredentials.map(c=>({...c,id:decode(c.id)}))} : {}),
    ...(allowCredentials ? {allowCredentials:allowCredentials.map(c=>({...c,id:decode(c.id)}))} : {}),
  };
}
function serialize(cred) {
  if (typeof cred.toJSON === 'function') return cred.toJSON();
  const response = cred.response;
  const data = {clientDataJSON:encode(response.clientDataJSON)};
  for (const name of ['attestationObject','authenticatorData','signature','userHandle']) {
    if (response[name]) data[name] = encode(response[name]);
  }
  if (response.getTransports) data.transports = response.getTransports();
  return {id:cred.id, rawId:encode(cred.rawId), type:cred.type, authenticatorAttachment:cred.authenticatorAttachment,
    clientExtensionResults:cred.getClientExtensionResults(), response:data};
}
async function post(action, fields) {
  const response = await fetch('/admin/passkey', {
    method:'POST', credentials:'same-origin', cache:'no-store', redirect:'error',
    headers:{'Content-Type':'application/json', Accept:'application/json'}, body:JSON.stringify({action,...fields}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Chaves de acesso indisponíveis.');
  return data;
}
function errorText(err) {
  if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
    return 'A confirmação foi cancelada, expirou ou não há chave disponível. A senha continua funcionando.';
  }
  if (err.name === 'InvalidStateError') return 'Este dispositivo já tem uma chave cadastrada ou a chave antiga precisa ser removida.';
  if (err.name === 'NotSupportedError' || err.name === 'SecurityError') return 'Este aparelho ou navegador não conseguiu abrir a chave de acesso. Use a senha.';
  return err instanceof TypeError ? 'Não foi possível se conectar. Confira a internet e tente de novo.' : err.message;
}
const ready = window.isSecureContext && typeof window.PublicKeyCredential === 'function' &&
  typeof navigator.credentials?.get === 'function' && typeof navigator.credentials?.create === 'function';
if (login && ready) {
  login.hidden = false;
  login.addEventListener('click', async () => {
    login.disabled = true;
    loginStatus.hidden = false;
    loginStatus.textContent = 'Confirme no seu dispositivo.';
    try {
      const {options} = await post('auth-options');
      const credential = await navigator.credentials.get({publicKey:requestOptions(options,false)});
      if (!credential) throw new Error('Nenhuma chave foi selecionada. Use a senha ou tente de novo.');
      await post('auth-finish',{credential:serialize(credential)});
      const next = new URL(login.dataset.next || '/admin',location.origin);
      location.replace(next.origin === location.origin && /^\/admin(?:\/|$)/.test(next.pathname) ? next.href : '/admin');
    } catch (error) {
      loginStatus.textContent = errorText(error);
      login.disabled = false;
    }
  });
}

if (manage) {
  const buttons = () => [...form.querySelectorAll('button')];
  function busy(value) { for (const button of buttons()) button.disabled = value; }
  const passwordInput = form.elements.namedItem('password');
  const registerButton = document.getElementById('passkey-register');
  const available = document.getElementById('passkey-unavailable');

  async function refresh() {
    const {keys} = await post('keys');
    list.replaceChildren();
    const fmt = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});
    for (const key of keys) {
      const row = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = `Criada em ${fmt.format(key.createdAt)}${key.lastUsed ? ' · Último uso '+fmt.format(key.lastUsed) : ''}`;
      const revoke = document.createElement('button');
      revoke.type = 'button';
      revoke.className = 'app-install';
      revoke.textContent = 'Revogar';
      revoke.setAttribute('aria-label','Revogar chave '+label.textContent);
      revoke.addEventListener('click',async () => {
        if (!form.reportValidity() || !confirm('Revogar esta chave e encerrar as sessões que entraram por ela?')) return;
        const password = passwordInput.value;
        passwordInput.value = '';
        busy(true);
        try {
          await post('revoke',{password,keyId:key.id});
          settingsStatus.textContent = 'Chave revogada. Remova também a chave antiga do gerenciador de senhas se ela continuar aparecendo.';
          await refresh().catch(() => { location.reload(); });
        } catch (error) { settingsStatus.textContent = errorText(error); }
        finally { busy(false); }
      });
      row.append(label,revoke);
      list.append(row);
    }
    if (!keys.length) {
      const empty = document.createElement('li');
      empty.textContent = 'Nenhuma chave cadastrada.';
      list.append(empty);
    }
  }

  registerButton.hidden = !ready;
  available.hidden = ready;
  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (!ready) return;
    const password = passwordInput.value;
    passwordInput.value = '';
    busy(true);
    settingsStatus.textContent = 'Confirme a criação da chave no seu celular.';
    try {
      const {options} = await post('register-options',{password});
      const credential = await navigator.credentials.create({publicKey:requestOptions(options,true)});
      if (!credential) throw new Error('O aparelho não criou a chave. Tente novamente.');
      await post('register-finish',{credential:serialize(credential)});
      settingsStatus.textContent = 'Chave criada. Na próxima entrada, toque em “Entrar com digital ou chave de acesso”.';
      await refresh().catch(()=>{});
    } catch (error) { settingsStatus.textContent = errorText(error); }
    finally { busy(false); }
  });
  const method = window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable;
  if (ready && typeof method === 'function') {
    method.call(PublicKeyCredential).then(supported => {
      if (!supported) { registerButton.hidden = true; available.hidden = false; }
    }).catch(()=>{});
  }
  refresh().catch(error=>{settingsStatus.textContent = errorText(error);});
}
