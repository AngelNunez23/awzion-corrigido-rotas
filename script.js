// ===== AWZION DIGITAL — MAIN SCRIPT =====

const API_BASE = window.location.origin;

// --- Header scroll effect ---
const header = document.getElementById('header');
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 50);
});

// --- Mobile menu ---
const hamburger = document.getElementById('hamburger');
const navLinks  = document.getElementById('navLinks');
hamburger.addEventListener('click', () => navLinks.classList.toggle('open'));
navLinks.querySelectorAll('a').forEach(a => a.addEventListener('click', () => navLinks.classList.remove('open')));

// --- Scroll reveal for service cards ---
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) entry.target.classList.add('visible');
  });
}, { threshold: 0.1 });

document.querySelectorAll('.service-card').forEach(card => observer.observe(card));

// --- Booking form submission ---
const bookingForm = document.getElementById('bookingForm');
const formStatus  = document.getElementById('formStatus');
const submitBtn   = document.getElementById('submitBtn');

bookingForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const data = {
    nome:     document.getElementById('nome').value.trim(),
    telefone: document.getElementById('telefone').value.trim(),
    email:    document.getElementById('email').value.trim(),
    pais:     document.getElementById('pais').value,
    servico:  document.getElementById('servico').value,
    horario:  document.getElementById('horario').value,
    mensagem: document.getElementById('mensagem').value.trim(),
  };

  if (!data.nome || !data.telefone || !data.email || !data.servico) {
    showStatus('error', '⚠️ Por favor, preencha todos os campos obrigatórios.');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enviando...';

  try {
    const resp = await fetch(`${API_BASE}/api/agendamentos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await resp.json();

    if (resp.ok) {
      showStatus('success', `✅ ${result.confirmacao || 'Agendamento enviado com sucesso!'} Código: ${result.codigo || result.id}. Guarde para consultar, reagendar ou cancelar.`);
      bookingForm.reset();
    } else {
      showStatus('error', result.error || '❌ Ocorreu um erro. Tente novamente.');
    }
  } catch {
    // Fallback: open WhatsApp with form data
    const msg = `Olá! Gostaria de agendar uma consulta.\n\n*Nome:* ${data.nome}\n*Serviço:* ${data.servico}\n*E-mail:* ${data.email}\n*Mensagem:* ${data.mensagem || 'Sem mensagem'}`;
    window.open(`https://wa.me/5511923210055?text=${encodeURIComponent(msg)}`, '_blank');
    showStatus('success', '✅ Redirecionando para WhatsApp... Seu agendamento será confirmado em breve.');
    bookingForm.reset();
  }

  submitBtn.disabled = false;
  submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Enviar Agendamento';
});

function showStatus(type, msg) {
  formStatus.className = `form-status ${type}`;
  formStatus.textContent = msg;
  formStatus.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  setTimeout(() => { formStatus.className = 'form-status'; formStatus.textContent = ''; }, 6000);
}

// ===== PREMIUM LOADER + REVEAL =====
window.addEventListener('load', () => {
  setTimeout(() => document.getElementById('premiumLoader')?.classList.add('hide'), 500);
  loadRatingSummary();
});

// Reveal all main sections/cards, not only service cards
const premiumObserver = new IntersectionObserver((entries) => {
  entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('visible'); });
}, { threshold: 0.08 });
document.querySelectorAll('.section, .hero-card, .pricing-card, .contact-item, .booking-form').forEach(el => premiumObserver.observe(el));

async function consultarAgendamento() {
  const code = document.getElementById('clientCode').value.trim();
  const out = document.getElementById('clientResult');
  if (!code) { out.innerHTML = 'Digite o código do agendamento.'; return; }
  out.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Consultando...';
  try {
    const r = await fetch(`${API_BASE}/api/cliente/agendamento/${encodeURIComponent(code)}`);
    const ag = await r.json();
    if (!r.ok) { out.innerHTML = ag.error || 'Não encontrado.'; return; }
    out.innerHTML = `
      <strong>${ag.nome}</strong><br>
      Serviço: ${ag.servico}<br>Status: <span class="gold">${ag.status}</span><br>
      Data: <input type="datetime-local" id="newDate" value="${(ag.data_agendada || '').slice(0,16)}">
      <div class="client-actions">
        <button onclick="reagendarCliente('${code}')">Reagendar</button>
        <button onclick="cancelarCliente('${code}')">Cancelar</button>
      </div>`;
  } catch { out.innerHTML = 'Erro ao consultar.'; }
}

async function reagendarCliente(code) {
  const data = document.getElementById('newDate')?.value || '';
  const r = await fetch(`${API_BASE}/api/cliente/agendamento/${encodeURIComponent(code)}`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify({data_agendada:data, status:'pendente'})});
  const d = await r.json(); alert(d.msg || d.error || 'Atualizado'); consultarAgendamento();
}
async function cancelarCliente(code) {
  const r = await fetch(`${API_BASE}/api/cliente/agendamento/${encodeURIComponent(code)}`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body: JSON.stringify({status:'cancelado'})});
  const d = await r.json(); alert(d.msg || d.error || 'Cancelado'); consultarAgendamento();
}
async function enviarAvaliacao() {
  const body = { codigo: document.getElementById('reviewCode').value.trim(), estrelas: document.getElementById('reviewStars').value, comentario: document.getElementById('reviewText').value.trim() };
  const r = await fetch(`${API_BASE}/api/avaliacoes`, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)});
  const d = await r.json(); alert(d.msg || d.error || 'Enviado'); loadRatingSummary();
}
async function loadRatingSummary() {
  try { const r = await fetch(`${API_BASE}/api/avaliacoes`); const d = await r.json(); const el = document.getElementById('ratingSummary'); if (el) el.textContent = `Avaliação Geral: ${d.media || '—'}/5 (${d.total || 0})`; } catch {}
}
