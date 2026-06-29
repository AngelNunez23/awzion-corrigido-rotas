// ===== AWZION DIGITAL — ADMIN PANEL JS =====

const API = window.location.origin;
let TOKEN = localStorage.getItem('awzion_token') || '';
let currentPage = 1;
let searchDebounce = null;
let currentAgId = null;
let charts = {};

// ── Topbar date
const topbarDate = document.getElementById('topbarDate');
if (topbarDate) {
  const now = new Date();
  topbarDate.textContent = now.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
}

// ── Init
window.addEventListener('DOMContentLoaded', () => {
  if (TOKEN) {
    showApp();
  }
});

// ────────────────────────────────────────────
// AUTH
// ────────────────────────────────────────────
async function doLogin() {
  const user = document.getElementById('loginUser').value.trim();
  const pass = document.getElementById('loginPass').value;
  const btn  = document.getElementById('loginBtn');
  const err  = document.getElementById('loginError');

  if (!user || !pass) { showLoginError('Preencha todos os campos.'); return; }

  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Entrando...';

  try {
    const r = await fetch(`${API}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: user, senha: pass })
    });
    const d = await r.json();

    if (r.ok) {
      TOKEN = d.token;
      localStorage.setItem('awzion_token', TOKEN);
      showApp();
    } else {
      showLoginError(d.error || 'Credenciais inválidas.');
    }
  } catch {
    showLoginError('Não foi possível conectar ao servidor. Verifique se o backend está rodando.');
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Entrar';
}

function showLoginError(msg) {
  const el = document.getElementById('loginError');
  el.textContent = msg; el.style.display = 'block';
}

function showApp() {
  document.getElementById('loginScreen').style.display = 'none';
  document.getElementById('appShell').style.display = 'flex';
  showPage('dashboard');
  loadDashboard();
}

async function doLogout() {
  try {
    await fetch(`${API}/api/admin/logout`, { method: 'POST', headers: authHeaders() });
  } catch {}
  TOKEN = '';
  localStorage.removeItem('awzion_token');
  location.reload();
}

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${TOKEN}` };
}

// ────────────────────────────────────────────
// NAVIGATION
// ────────────────────────────────────────────
function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  document.getElementById(`page-${page}`).classList.add('active');
  document.querySelector(`[data-page="${page}"]`)?.classList.add('active');

  const titles = { dashboard: 'Dashboard', agendamentos: 'Agendamentos', calendario: 'Calendário', automacoes: 'Automação', relatorios: 'Relatórios' };
  document.getElementById('pageTitle').textContent = titles[page] || page;

  if (page === 'agendamentos') loadAgendamentos();
  if (page === 'relatorios')   loadRelatorios();
  if (page === 'calendario')   setTimeout(loadCalendar, 80);

  // Close sidebar on mobile
  if (window.innerWidth < 900) closeSidebar();
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar').classList.toggle('collapsed');
}
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
}

// ────────────────────────────────────────────
// DASHBOARD
// ────────────────────────────────────────────
async function loadDashboard() {
  try {
    const r = await fetch(`${API}/api/admin/dashboard`, { headers: authHeaders() });
    if (r.status === 401) { doLogout(); return; }
    const d = await r.json();

    // KPI
    const t = d.totais;
    document.getElementById('kpiTotal').textContent       = t.total;
    document.getElementById('kpiHoje').textContent        = t.hoje;
    document.getElementById('kpiPendentes').textContent   = t.pendentes;
    document.getElementById('kpiConfirmados').textContent = t.confirmados;
    document.getElementById('kpiConcluidos').textContent  = t.concluidos;
    document.getElementById('kpiCancelados').textContent  = t.cancelados;
    animateNumber(document.getElementById('kpiReceita'), t.receita_estimada, true);
    animateNumber(document.getElementById('kpiClientes'), t.clientes_unicos);
    document.getElementById('kpiAvaliacao').textContent = `${t.avaliacao_media || 0}/5`;

    // Badge pendentes
    const badge = document.getElementById('badgePendente');
    badge.textContent = t.pendentes;
    badge.dataset.count = t.pendentes;
    badge.style.display = t.pendentes > 0 ? 'inline-block' : 'none';

    // Charts
    buildBarChart('chartMes',
      d.por_mes.map(r => r.mes),
      d.por_mes.map(r => r.total),
      'Agendamentos'
    );
    buildHBarChart('chartServico',
      d.por_servico.map(r => r.servico),
      d.por_servico.map(r => r.total)
    );
    buildDonut('chartStatus',
      ['Pendente', 'Confirmado', 'Concluído', 'Cancelado'],
      [t.pendentes, t.confirmados, t.concluidos, t.cancelados],
      ['#fb923c', '#60a5fa', '#4ade80', '#f87171']
    );
    buildDonut('chartPais',
      d.por_pais.map(r => r.pais === 'brasil' ? '🇧🇷 Brasil' : r.pais === 'rd' ? '🇩🇴 Rep. Dom.' : r.pais),
      d.por_pais.map(r => r.total),
      ['#E8B84B', '#60a5fa', '#c084fc']
    );

    // Recentes
    const tbody = document.getElementById('recentBody');
    tbody.innerHTML = '';
    if (!d.recentes.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="loading-cell">Nenhum agendamento ainda.</td></tr>';
    } else {
      d.recentes.forEach(ag => {
        tbody.innerHTML += `
          <tr>
            <td>#${ag.id}<br><small>${ag.codigo || ''}</small></td>
            <td>${esc(ag.nome)}</td>
            <td>${formatServico(ag.servico)}</td>
            <td>${ag.pais === 'brasil' ? '🇧🇷' : ag.pais === 'rd' ? '🇩🇴' : '🌍'}</td>
            <td><span class="status-badge status-${ag.status}">${capitalize(ag.status)}</span></td>
            <td>${formatDate(ag.criado_em)}</td>
          </tr>`;
      });
    }
  } catch (e) {
    console.error('Erro ao carregar dashboard:', e);
  }
}

// ────────────────────────────────────────────
// AGENDAMENTOS
// ────────────────────────────────────────────
async function loadAgendamentos() {
  const status = document.getElementById('filterStatus')?.value || '';
  const busca  = document.getElementById('searchInput')?.value || '';
  const tbody  = document.getElementById('agBody');
  tbody.innerHTML = '<tr><td colspan="9" class="loading-cell"><i class="fas fa-spinner fa-spin"></i> Carregando...</td></tr>';

  try {
    const params = new URLSearchParams({ pagina: currentPage, por_pagina: 15 });
    if (status) params.set('status', status);
    if (busca)  params.set('busca', busca);

    const r = await fetch(`${API}/api/admin/agendamentos?${params}`, { headers: authHeaders() });
    if (r.status === 401) { doLogout(); return; }
    const d = await r.json();

    tbody.innerHTML = '';
    if (!d.agendamentos.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="loading-cell">Nenhum agendamento encontrado.</td></tr>';
    } else {
      d.agendamentos.forEach(ag => {
        tbody.innerHTML += `
          <tr>
            <td><strong>#${ag.id}</strong><br><small>${ag.codigo || ''}</small></td>
            <td>${esc(ag.nome)}</td>
            <td>
              <div style="font-size:12px;color:#aaa">${esc(ag.email)}</div>
              <div>${esc(ag.telefone)}</div>
            </td>
            <td>${formatServico(ag.servico)}</td>
            <td>${ag.pais === 'brasil' ? '🇧🇷 BR' : ag.pais === 'rd' ? '🇩🇴 RD' : ag.pais}</td>
            <td style="font-size:12px;color:#aaa">${ag.horario || '—'}</td>
            <td><span class="status-badge status-${ag.status}">${capitalize(ag.status)}</span></td>
            <td style="font-size:12px;white-space:nowrap">${formatDate(ag.criado_em)}</td>
            <td><button class="btn-action" onclick="openModal(${ag.id})">Ver →</button></td>
          </tr>`;
      });
    }

    // Pagination
    const totalPages = Math.ceil(d.total / 15);
    buildPagination(totalPages);

  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="9" class="loading-cell">Erro ao carregar dados.</td></tr>';
    console.error(e);
  }
}

function buildPagination(total) {
  const el = document.getElementById('pagination');
  el.innerHTML = '';
  if (total <= 1) return;

  const prev = document.createElement('button');
  prev.className = 'page-btn'; prev.textContent = '‹';
  prev.disabled = currentPage === 1;
  prev.onclick = () => { currentPage--; loadAgendamentos(); };
  el.appendChild(prev);

  for (let i = 1; i <= total; i++) {
    const btn = document.createElement('button');
    btn.className = `page-btn ${i === currentPage ? 'active' : ''}`;
    btn.textContent = i;
    btn.onclick = () => { currentPage = i; loadAgendamentos(); };
    el.appendChild(btn);
  }

  const next = document.createElement('button');
  next.className = 'page-btn'; next.textContent = '›';
  next.disabled = currentPage === total;
  next.onclick = () => { currentPage++; loadAgendamentos(); };
  el.appendChild(next);
}

function debounceSearch() {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => { currentPage = 1; loadAgendamentos(); }, 400);
}

// ────────────────────────────────────────────
// MODAL
// ────────────────────────────────────────────
let allAgendamentos = [];

async function openModal(id) {
  try {
    const r = await fetch(`${API}/api/admin/agendamentos?por_pagina=1000`, { headers: authHeaders() });
    const d = await r.json();
    const ag = d.agendamentos.find(a => a.id === id);
    if (!ag) return;

    currentAgId = id;
    document.getElementById('modalTitle').textContent = `Agendamento #${id}`;

    const body = document.getElementById('modalBody');
    body.innerHTML = `
      <div class="modal-row"><span class="key">Nome</span><span class="val">${esc(ag.nome)}</span></div>
      <div class="modal-row"><span class="key">E-mail</span><span class="val">${esc(ag.email)}</span></div>
      <div class="modal-row"><span class="key">Telefone</span><span class="val">${esc(ag.telefone)}</span></div>
      <div class="modal-row"><span class="key">País</span><span class="val">${ag.pais === 'brasil' ? '🇧🇷 Brasil' : ag.pais === 'rd' ? '🇩🇴 Rep. Dom.' : ag.pais}</span></div>
      <div class="modal-row"><span class="key">Serviço</span><span class="val">${formatServico(ag.servico)}</span></div>
      <div class="modal-row"><span class="key">Horário</span><span class="val">${ag.horario || '—'}</span></div>
      <div class="modal-row"><span class="key">Mensagem</span><span class="val">${esc(ag.mensagem) || '—'}</span></div>
      <div class="modal-row"><span class="key">Criado em</span><span class="val">${formatDate(ag.criado_em)}</span></div>
    `;

    document.getElementById('modalStatus').value = ag.status;

    document.getElementById('modalSaveBtn').onclick = () => saveStatus(id);
    document.getElementById('modalDeleteBtn').onclick = () => confirmDelete(id);

    // WhatsApp quick link
    const wppLink = document.createElement('a');
    wppLink.href = `https://wa.me/${ag.telefone.replace(/\D/g, '')}?text=Olá ${encodeURIComponent(ag.nome)}, recebemos seu agendamento na Awzion Digital!`;
    wppLink.target = '_blank';
    wppLink.className = 'btn-action';
    wppLink.style.marginLeft = 'auto';
    wppLink.innerHTML = '<i class="fab fa-whatsapp"></i> WhatsApp';
    document.querySelector('.modal-footer').appendChild(wppLink);

    document.getElementById('modalOverlay').classList.add('open');
  } catch (e) {
    console.error(e);
  }
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
  currentAgId = null;
  // Remove extra WPP links
  document.querySelectorAll('.modal-footer .btn-action').forEach(el => el.remove());
}

async function saveStatus(id) {
  const status = document.getElementById('modalStatus').value;
  try {
    await fetch(`${API}/api/admin/agendamentos/${id}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ status })
    });
    closeModal();
    loadAgendamentos();
    loadDashboard();
  } catch (e) { console.error(e); }
}

async function confirmDelete(id) {
  if (!confirm(`Excluir agendamento #${id}? Esta ação não pode ser desfeita.`)) return;
  try {
    await fetch(`${API}/api/admin/agendamentos/${id}`, { method: 'DELETE', headers: authHeaders() });
    closeModal();
    loadAgendamentos();
    loadDashboard();
  } catch (e) { console.error(e); }
}

// ────────────────────────────────────────────
// RELATÓRIOS
// ────────────────────────────────────────────
async function loadRelatorios() {
  try {
    const r = await fetch(`${API}/api/admin/dashboard`, { headers: authHeaders() });
    const d = await r.json();
    const t = d.totais;

    buildLineChart('chartRelMes',
      d.por_mes.map(r => r.mes),
      d.por_mes.map(r => r.total)
    );
    buildHBarChart('chartRelServico',
      d.por_servico.map(r => r.servico),
      d.por_servico.map(r => r.total)
    );
    buildDonut('chartRelStatus',
      ['Pendente', 'Confirmado', 'Concluído', 'Cancelado'],
      [t.pendentes, t.confirmados, t.concluidos, t.cancelados],
      ['#fb923c', '#60a5fa', '#4ade80', '#f87171']
    );
    buildDonut('chartRelPais',
      d.por_pais.map(r => r.pais === 'brasil' ? '🇧🇷 Brasil' : r.pais === 'rd' ? '🇩🇴 Rep. Dom.' : r.pais),
      d.por_pais.map(r => r.total),
      ['#E8B84B', '#60a5fa', '#c084fc']
    );
  } catch (e) { console.error(e); }
}

// ────────────────────────────────────────────
// CHART BUILDERS
// ────────────────────────────────────────────
const GOLD = '#E8B84B';
const chartDefaults = {
  plugins: { legend: { labels: { color: '#888', font: { size: 11 } } } },
  scales: {
    x: { ticks: { color: '#666', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
    y: { ticks: { color: '#666', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } }
  }
};

function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }

function buildBarChart(id, labels, data, label) {
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  charts[id] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ label, data, backgroundColor: 'rgba(232,184,75,0.7)', borderColor: GOLD, borderWidth: 1, borderRadius: 4 }]
    },
    options: { responsive: true, ...chartDefaults }
  });
}

function buildLineChart(id, labels, data) {
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  charts[id] = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Agendamentos', data,
        borderColor: GOLD, backgroundColor: 'rgba(232,184,75,0.1)',
        tension: 0.4, fill: true, pointBackgroundColor: GOLD, pointRadius: 5
      }]
    },
    options: { responsive: true, ...chartDefaults }
  });
}

function buildHBarChart(id, labels, data) {
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  const colors = ['rgba(232,184,75,0.8)', 'rgba(96,165,250,0.8)', 'rgba(74,222,128,0.8)', 'rgba(251,146,60,0.8)', 'rgba(192,132,252,0.8)', 'rgba(248,113,113,0.8)'];
  charts[id] = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: labels.map(l => formatServico(l)),
      datasets: [{ label: 'Total', data, backgroundColor: colors.slice(0, data.length), borderRadius: 4 }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#666', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
        y: { ticks: { color: '#aaa', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)' } }
      }
    }
  });
}

function buildDonut(id, labels, data, colors) {
  destroyChart(id);
  const ctx = document.getElementById(id);
  if (!ctx) return;
  const total = data.reduce((a, b) => a + b, 0);
  if (total === 0) return;
  charts[id] = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: colors || [GOLD, '#60a5fa', '#4ade80', '#f87171'], borderWidth: 2, borderColor: '#161616' }]
    },
    options: {
      responsive: true,
      cutout: '65%',
      plugins: { legend: { position: 'bottom', labels: { color: '#888', font: { size: 11 }, padding: 12 } } }
    }
  });
}

// ────────────────────────────────────────────
// UTILS
// ────────────────────────────────────────────
function esc(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; }
function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function formatServico(s) {
  const map = {
    'landing-page': 'Landing Page',
    'site-profissional': 'Site Profissional',
    'site-premium-agendamento': 'Site Premium + Agendamento',
    'automacao-whatsapp': 'Automação WhatsApp',
    'ecommerce': 'E-commerce',
    'multicalculo': 'Multicálculo',
    'business-system': 'Business System',
    'outro': 'Outro'
  };
  return map[s] || capitalize(s);
}

// ── Login on Enter key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.getElementById('loginScreen').style.display !== 'none') doLogin();
});

// ===== PREMIUM ADMIN ADDITIONS =====
function animateNumber(el, target, money=false) {
  if (!el) return;
  const final = Number(target || 0);
  const start = 0, duration = 700, t0 = performance.now();
  function step(t) {
    const p = Math.min((t - t0) / duration, 1);
    const v = Math.floor(start + (final - start) * p);
    el.textContent = money ? v.toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) : v;
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

let calendarInstance = null;
async function loadCalendar() {
  const el = document.getElementById('calendar');
  if (!el || !window.FullCalendar) return;
  if (calendarInstance) { calendarInstance.refetchEvents(); loadBusySlots(); return; }
  calendarInstance = new FullCalendar.Calendar(el, {
    initialView: 'dayGridMonth', locale: 'pt-br', height: 'auto', editable: true, selectable: true,
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek,timeGridDay' },
    buttonText: { today:'Hoje', month:'Mês', week:'Semana', day:'Dia' },
    events: async (info, success, failure) => {
      try { const r = await fetch(`${API}/api/admin/calendar`, {headers: authHeaders()}); success(await r.json()); } catch(e){ failure(e); }
    },
    eventDrop: async (info) => {
      await fetch(`${API}/api/admin/agendamentos/${info.event.id}`, {method:'PATCH', headers: authHeaders(), body: JSON.stringify({data_agendada: info.event.start.toISOString()})});
      loadAgendamentos(); loadDashboard(); loadBusySlots();
    },
    eventClick: (info) => openModal(Number(info.event.id))
  });
  calendarInstance.render();
  loadBusySlots();
}

async function loadBusySlots() {
  const el = document.getElementById('busySlots'); if (!el) return;
  const dia = new Date().toISOString().slice(0,10);
  try {
    const r = await fetch(`${API}/api/admin/horarios-ocupados?dia=${dia}`, {headers: authHeaders()});
    const rows = await r.json();
    el.innerHTML = rows.length ? rows.map(a => `<div class="busy-item"><strong>${formatDate(a.data_agendada)}</strong> — ${esc(a.nome)} • ${formatServico(a.servico)} <span class="status-badge status-${a.status}">${a.status}</span></div>`).join('') : 'Nenhum horário ocupado hoje.';
  } catch { el.textContent = 'Erro ao carregar horários.'; }
}

async function criarBackup() {
  const r = await fetch(`${API}/api/admin/backups`, {method:'POST', headers: authHeaders()});
  const d = await r.json(); alert(d.msg ? `${d.msg}\n${d.arquivo}` : (d.error || 'Erro'));
}

async function processarLembretes() {
  const r = await fetch(`${API}/api/admin/automacoes/processar`, {method:'POST', headers: authHeaders()});
  const d = await r.json(); alert(`Lembretes processados: ${(d.processados || []).length}`);
}

async function exportPdf() {
  const r = await fetch(`${API}/api/admin/export/pdf`, {headers: authHeaders()});
  const html = await r.text();
  const blob = new Blob([html], {type:'text/html'});
  window.open(URL.createObjectURL(blob), '_blank');
}
