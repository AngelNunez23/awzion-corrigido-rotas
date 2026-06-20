# AWZION DIGITAL — Sistema Completo

## 📁 Arquivos

| Arquivo | Descrição |
|---|---|
| `index.html` | Site público principal |
| `style.css` | Estilos do site público |
| `script.js` | JavaScript do site público |
| `admin.html` | Painel administrativo |
| `admin.css` | Estilos do painel admin |
| `admin.js` | JavaScript do painel admin |
| `app.py` | Backend Flask + SQLite (API REST) |

---

## 🚀 Como rodar

### 1. Instalar dependências Python
```bash
pip install -r requirements.txt
```

### 2. Iniciar o backend
```bash
python app.py
```
O servidor vai rodar em: `http://localhost:5000`

### 3. Abrir o site
Abra o arquivo `index.html` no navegador (ou coloque num servidor).

### 4. Acessar o painel admin
Abra `admin.html` no navegador.
- **Usuário:** `admin`
- **Senha:** `awzion2025`

> ⚠️ Altere a senha em `app.py` antes de colocar no ar!

---

## 🔧 Personalizar antes de publicar

### No `index.html`:
- `id="link-instagram"` → coloque o link real do Instagram
- `id="link-facebook"` → coloque o link real do Facebook
- `id="link-tiktok"` → coloque o link real do TikTok
- `id="footer-instagram"`, `id="footer-facebook"`, `id="footer-tiktok"` → mesmos links no rodapé

### No `script.js`:
- `const API_BASE = 'http://localhost:5000'`
  → Troque pela URL do seu servidor de produção

### No `admin.js`:
- `const API = 'http://localhost:5000'`
  → Troque pela URL do seu servidor de produção

### No `app.py`:
```python
ADMIN_USER = 'admin'      # Mude o usuário
ADMIN_PASS = 'awzion2025' # Mude a senha
```

---

## ✨ Melhorias Premium adicionadas

- Visual premium preto + dourado com glassmorphism
- Loader inicial, animações suaves e logo dourado melhorado
- Dashboard com contadores animados, receita estimada, clientes únicos e avaliação média
- Calendário visual com FullCalendar, visão mês/semana/dia e arrastar agendamento
- Horários ocupados
- Exportação imprimível em PDF
- Confirmação automática registrada por e-mail/WhatsApp
- Lembretes 24h e 2h via processamento no painel
- Área do cliente para consultar, reagendar e cancelar usando código
- Sistema de avaliações com média automática
- Segurança melhorada: hash de senha, JWT, limite de login e backup SQLite

### SMTP opcional
Para enviar e-mail real, configure no servidor:
```bash
SMTP_HOST=smtp.seudominio.com
SMTP_PORT=587
SMTP_USER=seu@email.com
SMTP_PASS=sua_senha
SMTP_FROM=contato@awziondigital.com.br
AWZION_SECRET_KEY=uma_chave_grande
AWZION_ADMIN_USER=admin
AWZION_ADMIN_PASS=sua_senha
```

## 📊 Funcionalidades do Admin

- ✅ Login seguro com token
- ✅ Dashboard com KPIs (total, hoje, pendentes, confirmados, etc.)
- ✅ Gráfico de barras: agendamentos por mês
- ✅ Gráfico horizontal: serviços mais solicitados
- ✅ Gráfico donut: status dos agendamentos
- ✅ Gráfico donut: agendamentos por país
- ✅ Lista completa com busca e filtro por status
- ✅ Paginação
- ✅ Modal de detalhes com link direto para WhatsApp do cliente
- ✅ Atualizar status (Pendente → Confirmado → Concluído / Cancelado)
- ✅ Excluir agendamento
- ✅ Página de relatórios

---

## 🌐 Deploy sugerido

**Backend (Python):**
- Railway.app (gratuito)
- Render.com (gratuito)
- VPS própria

**Frontend (HTML/CSS/JS):**
- Netlify (gratuito)
- Vercel (gratuito)
- GitHub Pages

Lembre de atualizar as URLs da API nos arquivos JS após o deploy!
