/* Opslag en accounts via Supabase.
   Geeft de editor dezelfde kleine interface als voorheen: use('db') met collection/doc/onSnapshot
   en use('user') met me/can/profiles. Zonder ingevulde config.js bestaat window.grafOpslag niet. */
(function(){
  'use strict';
  const cfg = window.GRAF_CONFIG || {};
  if(!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) return;

  // Links uit een uitnodiging of "wachtwoord vergeten" bevatten type=invite / type=recovery.
  const wachtwoordNodig = /[#&]type=(invite|recovery)\b/.test(location.hash);
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  const TABEL = { stones:'stenen', settings:'instellingen', templates:'zerken' };
  const tabelVan = pad => pad.startsWith('data/users/') ? 'ontwerpen' : TABEL[pad];
  const AZ = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const nieuwId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), b => AZ[b % AZ.length]).join('');
  const kopie = o => JSON.parse(JSON.stringify(o));

  /** Supabase-fout naar de foutcodes die de editor kent. */
  function fout(e){
    const c = e && e.code;
    const code = c === '42501' || c === '23514' || c === 'P0002' ? 'invalid_argument'   // niet toegelaten of ongeldig
      : c === '53100' || c === '25006' ? 'quota_exceeded' : 'unavailable';
    return Object.assign(new Error((e && e.message) || 'opslag'), { code });
  }
  const goed = r => { if(r.error) throw fout(r.error); return r.data; };

  /** Alle rijen van een tabel, per 200. */
  async function leesAlles(tabel){
    const uit = [];
    for(let van = 0; ; van += 200){
      const d = goed(await sb.from(tabel).select('id,data').order('id').range(van, van + 199));
      uit.push(...d);
      if(d.length < 200) return uit;
    }
  }

  /* ---------- aanmelding ---------- */
  const api = { status:'uit', email:'', wachtwoordNodig:false };   // status: uit | wacht | aan | fout
  let ik = null, zelfAfgemeld = false;
  const klaar = (async () => {
    const { data, error } = await sb.auth.getSession();
    const s = data && data.session;
    if(!s){ if(error) api.status = 'fout'; return; }
    api.email = s.user.email || '';
    const r = await sb.from('medewerkers').select('id,naam,actief').eq('id', s.user.id).maybeSingle();
    if(r.error){ api.status = 'fout'; return; }
    if(!r.data || !r.data.actief){ api.status = 'wacht'; return; }
    ik = { id:r.data.id, name:r.data.naam };
    api.status = 'aan'; api.wachtwoordNodig = wachtwoordNodig;
  })().catch(() => { api.status = 'fout'; });
  sb.auth.onAuthStateChange(ev => {
    if(ev === 'SIGNED_OUT' && ik && !zelfAfgemeld) window.dispatchEvent(new Event('graf-afgemeld'));
  });

  /* ---------- een tabel, live bijgehouden ---------- */
  const bronnen = {};
  function bron(tabel){
    if(bronnen[tabel]) return bronnen[tabel];
    const b = bronnen[tabel] = { rijen:new Map(), geladen:false, luisteraars:new Set(), versie:0 };
    let bezig = null, opnieuw = false, timer = null;
    b.meld = () => { for(const l of [...b.luisteraars]) l.ok(); };
    b.laad = () => {
      if(bezig){ opnieuw = true; return bezig; }
      bezig = (async () => {
        try{
          let v, rijen;
          do { opnieuw = false; v = b.versie; rijen = await leesAlles(tabel); } while(opnieuw || v !== b.versie);
          b.rijen = new Map(rijen.map(r => [r.id, r.data])); b.geladen = true; b.meld();
        }catch(e){ if(!b.geladen) for(const l of [...b.luisteraars]) l.fout(e.code ? e : fout(e)); }
        finally{ bezig = null; }
      })();
      return bezig;
    };
    const straks = () => { clearTimeout(timer); timer = setTimeout(b.laad, 250); };
    b.laad();
    if(ik){
      let eerder = false;
      sb.channel('tabel-' + tabel).on('postgres_changes', { event:'*', schema:'public', table:tabel }, straks)
        .subscribe(st => { if(st === 'SUBSCRIBED'){ if(eerder) straks(); eerder = true; } });   // na een onderbreking: opnieuw lezen
    }
    document.addEventListener('visibilitychange', () => { if(!document.hidden) straks(); });
    return b;
  }
  const momentopname = (b, id) => { const d = b.rijen.get(id); return { id, exists:d !== undefined, data:() => d === undefined ? undefined : kopie(d), metadata:{ fromCache:!b.geladen } }; };

  function doc(pad, id){
    const tabel = tabelVan(pad), b = () => bron(tabel);
    return {
      id, path:pad + '/' + id,
      onSnapshot(ok, nok){
        const x = b(), l = { ok:() => ok(momentopname(x, id)), fout:nok || (() => {}) };
        x.luisteraars.add(l); if(x.geladen) l.ok();
        return () => x.luisteraars.delete(l);
      },
      async set(data){ goed(await sb.from(tabel).upsert({ id, data })); const x = b(); x.versie++; x.rijen.set(id, kopie(data)); x.meld(); },
      async update(patch){ const d = goed(await sb.rpc('document_bijwerken', { tabel, doc_id:id, patch })); const x = b(); x.versie++; x.rijen.set(id, d); x.meld(); },
      async delete(){ goed(await sb.from(tabel).delete().eq('id', id)); const x = b(); x.versie++; x.rijen.delete(id); x.meld(); },
    };
  }
  const db = {
    collection(pad){
      return {
        doc:id => doc(pad, id || nieuwId()),
        onSnapshot(ok, nok){
          const b = bron(tabelVan(pad)), l = { ok:() => ok({ docs:[...b.rijen.keys()].map(id => momentopname(b, id)), metadata:{ fromCache:!b.geladen } }), fout:nok || (() => {}) };
          b.luisteraars.add(l); if(b.geladen) l.ok();
          return () => b.luisteraars.delete(l);
        },
      };
    },
    doc(pad){ const i = pad.lastIndexOf('/'); return doc(pad.slice(0, i), pad.slice(i + 1)); },
  };
  const user = {
    me:async () => ik,
    can:async () => !!ik,
    async profiles(ids){
      const uuid = ids.filter(x => /^[0-9a-f-]{36}$/i.test(x)); if(!uuid.length) return {};
      return Object.fromEntries(goed(await sb.from('medewerkers').select('id,naam').in('id', uuid)).map(r => [r.id, { name:r.naam }]));
    },
  };

  /* ---------- wat de editor gebruikt ---------- */
  const TEAM = ['stenen', 'instellingen', 'zerken'];
  Object.assign(api, {
    async use(n){ await klaar; return n === 'db' ? db : n === 'user' ? user : null; },
    async aanmelden(email, password){
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if(!error) return '';
      if(error.code === 'invalid_credentials') return 'E-mailadres of wachtwoord klopt niet.';
      if(error.code === 'email_not_confirmed') return 'Dit e-mailadres is nog niet bevestigd. Vraag de beheerder om hulp.';
      if(error.status === 429) return 'Te veel pogingen. Probeer het over enkele minuten opnieuw.';
      return 'Aanmelden lukt nu niet. Controleer de internetverbinding en probeer opnieuw.';
    },
    async afmelden(){ zelfAfgemeld = true; await sb.auth.signOut({ scope:'local' }).catch(() => {}); },
    async vergeten(email){
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo:location.href.split('#')[0] });
      return error ? 'De e-mail kon niet verstuurd worden. Vraag de beheerder om hulp.' : '';
    },
    async nieuwWachtwoord(password){
      const { error } = await sb.auth.updateUser({ password });
      if(!error){ api.wachtwoordNodig = false; return ''; }
      return error.code === 'weak_password' ? 'Kies een sterker wachtwoord.' : error.code === 'same_password' ? 'Kies een ander wachtwoord dan het huidige.' : 'Wijzigen lukte niet. Meld u opnieuw aan en probeer nog eens.';
    },
    async exporteer(){
      const uit = { soort:'grafmonument-back-up', versie:1, gemaakt:new Date().toISOString() };
      for(const t of [...TEAM, 'ontwerpen']) uit[t] = await leesAlles(t);
      return uit;
    },
    async importeer(b){
      let n = 0;
      for(const t of [...TEAM, 'ontwerpen']){
        for(const r of Array.isArray(b[t]) ? b[t] : []){
          if(!r || typeof r.id !== 'string' || !r.data || typeof r.data !== 'object') continue;
          let res = await sb.from(t).upsert({ id:r.id, data:r.data });
          if(res.error && res.error.code === '42501' && t === 'ontwerpen') res = await sb.from(t).insert({ id:nieuwId(), data:r.data });   // van een ander account: als kopie
          goed(res); n++;
        }
        if(bronnen[t]){ bronnen[t].versie++; await bronnen[t].laad(); }
      }
      return n;
    },
  });
  window.grafOpslag = api;
})();
