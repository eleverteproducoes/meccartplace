(() => {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt !== undefined) n.textContent = txt;
    return n;
  };

  const personas = {
    ceo: { nick: 'CEO', role: 'Presidência do Conselho', color: '#8a671f' },
    owner: { nick: 'Você (Admin)', role: 'Direção', color: '#385bc9' },
    researcher: { nick: 'Lívia', role: 'Curadoria', color: '#6366f1' },
    producthunter: { nick: 'Caio', role: 'Produtos e Fotos', color: '#0ea5e9' },
    priceintel: { nick: 'Lucas', role: 'Preços e Estoque', color: '#8b5cf6' },
    siteeditor: { nick: 'Sofia', role: 'Editora do Site', color: '#14b8a6' },
    copywriter: { nick: 'Maya', role: 'Marketing e Redes', color: '#ec4899' },
    publisher: { nick: 'Helena', role: 'SEO e Vitrine', color: '#10b981' },
    analyst: { nick: 'Rafaela', role: 'Analista', color: '#f59e0b' },
    partnerhunter: { nick: 'Gabriel', role: 'Parcerias', color: '#f97316' },
  };

  let busy = false;

  function avatar(agentId) {
    const p = personas[agentId] || personas.researcher;
    const box = el('div', 'feed-avatar');
    box.style.setProperty('--agent-color', p.color);
    if (agentId === 'owner'||agentId==='ceo') {
      box.textContent = agentId==='ceo'?'CEO':'ADM';
      box.style.fontWeight = '700';
      box.style.fontSize = '11px';
      return box;
    }
    const img = el('img', 'agent-photo');
    img.src = `/assets/team/${agentId}.webp`;
    img.alt = p.nick;
    box.append(img);
    return box;
  }

  function render(data) {
    const executiveLabels={support:'Apoio do CEO',veto:'Veto do CEO',council_rejected:'Quórum não atingido'};
    const executive=(data.proposals||[]).find(item=>item.executive_outcome);
    $('chat-executive').textContent=executive
      ? executiveLabels[executive.executive_outcome]+' · '+executive.title+' · '+executive.executive_rationale
      : 'Nenhuma deliberação executiva registrada.';
    const members = $('chat-members');
    members.replaceChildren();
    for (const a of data.agents || []) {
      const p = personas[a.id] || personas.researcher;
      const row = el('div', 'chat-member');
      const info = el('div');
      info.append(el('strong', '', p.nick), el('small', '', ` · ${a.role}`));
      row.append(avatar(a.id), info);
      members.append(row);
    }

    const feed = $('chat-feed');
    feed.replaceChildren();
    const councilTopics = new Set(['Sala do Conselho', 'Conselho Unânime de Fotos', 'Votação de Catálogo', 'Pauta do Admin', 'Auditoria Completa da Operação']);
    const msgs = [...(data.messages || [])].filter((m) => councilTopics.has(m.topic) || m.to_agent === 'council').reverse();
    if (!msgs.length) {
      feed.append(el('p', 'hint', 'A sala está pronta. Escolha uma pauta ao lado ou digite uma pergunta abaixo para iniciar o debate.'));
    } else {
      for (const m of msgs) {
        const p = personas[m.from_agent] || personas.researcher;
        const bubble = el('article', 'chat-bubble' + (m.from_agent === 'owner' ? ' is-owner' : ''));
        bubble.style.setProperty('--agent-color', p.color);
        const body = el('div', 'chat-bubble-body');
        const meta = el('div', 'feed-meta');
        meta.append(el('strong', '', p.nick), el('span', 'council-badge', m.topic), el('span', '', new Date(m.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })));
        body.append(meta, el('p', 'feed-detail', m.message));
        bubble.append(avatar(m.from_agent), body);
        feed.append(bubble);
      }
      feed.scrollTop = feed.scrollHeight;
    }

    const decBox = $('chat-decisions');
    decBox.replaceChildren();
    const decisions = (data.proposals || []).slice(0, 6);
    if (!decisions.length) {
      decBox.append(el('p', 'hint', 'Nenhuma decisão registrada ainda.'));
      return;
    }
    for (const d of decisions) {
      const item = el('article', 'feed-item');
      item.style.setProperty('--agent-color', '#f59e0b');
      const body = el('div');
      const meta = el('div', 'feed-meta');
      const st = el('span', 'feed-status', ({approved:'Apoiada',applied:'Aplicada',rejected:'Recusada',vetoed:'Vetada',executive_review:'Aguardando CEO',awaiting_review:'Aguardando administração',reviewed:'Revisada',unchanged:'Sem alteração'})[d.status]||'Em votação');
      st.dataset.status = ['rejected','vetoed'].includes(d.status) ? 'error' : ['voting','executive_review','awaiting_review'].includes(d.status)?'warning':'ok';
      meta.append(el('strong', '', d.kind === 'council_decision' ? 'Decisão de Debate' : d.kind === 'update_image' ? 'Conselho Unânime de Fotos' : 'Consenso'), st, el('span', '', new Date(d.created_at).toLocaleString('pt-BR')));
      body.append(meta, el('h3', 'feed-title', d.title));
      if (d.detail) body.append(el('p', 'feed-detail', d.detail));
      if(d.executive_outcome)body.append(el('strong','',executiveLabels[d.executive_outcome]),
        el('p','feed-detail',d.executive_rationale),el('p','feed-detail','Lição registrada: '+d.executive_lesson));
      for(const [id,reason] of Object.entries(d.executiveArguments?.advisers||{}))
        body.append(el('p','feed-detail',(personas[id]?.nick||id)+' · Parecer: '+reason));
      const votes = Object.entries(d.votes || {});
      if (votes.length) {
        const vlist = el('div', 'proposal-votes');
        for (const [vid, v] of votes) {
          vlist.append(el('span', 'vote-chip ' + (v.approve ? 'yes' : 'no'), `${v.approve ? '✓' : '✕'} ${personas[vid]?.nick || vid}: ${v.reason}`));
        }
        body.append(vlist);
      }
      item.append(avatar(d.author_id || 'analyst'), body);
      decBox.append(item);
    }
  }

  async function load() {
    try {
      const r = await fetch('/admin/team-data', { cache: 'no-store' });
      const data = await r.json();
      if (r.ok) render(data);
    } catch {}
  }

  function debateStatus(result){
    const outcomes={support:'Apoio do CEO',veto:'Veto do CEO',council_rejected:'Sem maioria do Conselho'};
    return (outcomes[result.outcome]||'Decisão registrada')+' · '+result.decisionTitle+
      ' ('+result.approvals+'/'+result.totalVotes+' votos favoráveis)';
  }

  async function discuss(topic) {
    if (busy) return;
    busy = true;
    $('chat-send').disabled = true;
    $('chat-status').textContent = 'Os agentes estão debatendo e votando no Conselho…';
    try {
      const r = await fetch('/admin/team-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chatroom_discuss', topic }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(data.error || 'Erro ao debater.');
      $('chat-input').value = '';
      render(data);
      $('chat-status').textContent = data.debateResult
        ? debateStatus(data.debateResult)
        : 'Debate concluído.';
    } catch (e) {
      $('chat-status').textContent = e.message;
    } finally {
      busy = false;
      $('chat-send').disabled = false;
    }
  }

  $('chat-form').onsubmit = (e) => {
    e.preventDefault();
    discuss($('chat-input').value.trim());
  };
  document.querySelectorAll('.chat-prompt-btn').forEach((btn) => {
    btn.onclick = () => discuss(btn.dataset.topic || '');
  });
  if ($('chat-audit')) {
    $('chat-audit').onclick = async () => {
      if (busy) return;
      busy = true;
      $('chat-audit').disabled = true;
      $('chat-send').disabled = true;
      $('chat-status').textContent = 'Conselho reunido analisando toda a operação (catálogo, tráfego, preços, redes e financeiro)…';
      try {
        const r = await fetch('/admin/team-data', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'council_audit' }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(data.error || 'Erro ao auditar operação.');
        render(data);
        $('chat-status').textContent = data.debateResult
          ? debateStatus(data.debateResult)
          : 'Auditoria concluída.';
      } catch (e) {
        $('chat-status').textContent = e.message;
      } finally {
        busy = false;
        $('chat-audit').disabled = false;
        $('chat-send').disabled = false;
      }
    };
  }
  $('chat-refresh').onclick = load;
  setInterval(() => { if (!busy && !document.hidden) load(); }, 10000);
  load();
})();
