"""
AWZION DIGITAL — Backend Flask + SQLite Premium
Instalar: pip install flask flask-cors pyjwt
Rodar:    python app.py

Recursos adicionados:
- Senha com hash PBKDF2, JWT real com fallback nativo
- Limite de tentativas de login
- Dashboard completo: receita estimada, clientes únicos, top serviços, últimos 5
- Agenda visual: eventos, horários ocupados, arrastar/remarcar
- Área do cliente: consultar, reagendar e cancelar por código
- Avaliações com média automática
- Exportação HTML imprimível em PDF
- Backup automático SQLite
- Logs de automação + e-mail opcional via SMTP por variáveis de ambiente
"""
from flask import Flask, request, jsonify, Response, send_from_directory, redirect
from flask_cors import CORS
import sqlite3, os, hashlib, secrets, hmac, base64, json, shutil, smtplib
from email.message import EmailMessage
from datetime import datetime, timedelta
from functools import wraps

try:
    import jwt  # pip install pyjwt
except Exception:
    jwt = None

app = Flask(__name__)
CORS(app)

DB_PATH = 'awzion.db'
BACKUP_DIR = 'backups'
SECRET_KEY = os.environ.get('AWZION_SECRET_KEY')
ADMIN_USER = os.environ.get('AWZION_ADMIN_USER')
ADMIN_PASS = os.environ.get('AWZION_ADMIN_PASS')
ADMIN_PASS_HASH = os.environ.get('AWZION_ADMIN_PASS_HASH')
LOGIN_ATTEMPTS = {}
SERVICE_PRICES = {
    # Valores em R$ usados para calcular a Receita Estimada no dashboard.
    # Mantém o painel com o valor correto quando alguém envia um agendamento.
    'landing-page': 700,
    'site-profissional': 1200,
    'site-premium-agendamento': 2000,
    'automacao-whatsapp': 900,
    'ecommerce': 2500,
    'multicalculo': 500,
    'business-system': 1000,
    'outro': 0,
}
CONFIRM_MSG = '💄 Seu agendamento foi recebido com sucesso.\nEm breve entraremos em contato.'

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 180000).hex()
    return f'pbkdf2_sha256${salt}${digest}'

def verify_password(password, stored_hash):
    try:
        alg, salt, digest = stored_hash.split('$')
        new_digest = hashlib.pbkdf2_hmac('sha256', password.encode(), salt.encode(), 180000).hex()
        return hmac.compare_digest(new_digest, digest)
    except Exception:
        return False

def admin_hash():
    return ADMIN_PASS_HASH or hash_password(ADMIN_PASS, 'awzion-default-salt')

def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b'=').decode()

def create_token(user):
    payload = {'sub': user, 'exp': int((datetime.utcnow() + timedelta(hours=8)).timestamp())}
    if jwt:
        return jwt.encode(payload, SECRET_KEY, algorithm='HS256')
    header = b64url(json.dumps({'alg': 'HS256', 'typ': 'JWT'}).encode())
    body = b64url(json.dumps(payload).encode())
    sig = hmac.new(SECRET_KEY.encode(), f'{header}.{body}'.encode(), hashlib.sha256).digest()
    return f'{header}.{body}.{b64url(sig)}'

def decode_token(token):
    try:
        if jwt:
            return jwt.decode(token, SECRET_KEY, algorithms=['HS256'])
        header, body, sig = token.split('.')
        expected = b64url(hmac.new(SECRET_KEY.encode(), f'{header}.{body}'.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, sig):
            return None
        payload = json.loads(base64.urlsafe_b64decode(body + '=' * (-len(body) % 4)))
        if payload.get('exp', 0) < int(datetime.utcnow().timestamp()):
            return None
        return payload
    except Exception:
        return None

def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token or not decode_token(token):
            return jsonify({'error': 'Não autorizado'}), 401
        return f(*args, **kwargs)
    return decorated

def column_exists(db, table, column):
    return any(r['name'] == column for r in db.execute(f'PRAGMA table_info({table})').fetchall())

def init_db():
    os.makedirs(BACKUP_DIR, exist_ok=True)
    with get_db() as db:
        db.execute('''CREATE TABLE IF NOT EXISTS agendamentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            codigo TEXT UNIQUE,
            nome TEXT NOT NULL,
            email TEXT NOT NULL,
            telefone TEXT NOT NULL,
            pais TEXT DEFAULT 'brasil',
            servico TEXT NOT NULL,
            horario TEXT,
            data_agendada TEXT,
            mensagem TEXT,
            status TEXT DEFAULT 'pendente',
            confirmado_msg_enviado INTEGER DEFAULT 0,
            lembrete_24h_enviado INTEGER DEFAULT 0,
            lembrete_2h_enviado INTEGER DEFAULT 0,
            criado_em TEXT DEFAULT CURRENT_TIMESTAMP,
            atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )''')
        for col, typ in {
            'codigo':'TEXT','data_agendada':'TEXT','confirmado_msg_enviado':'INTEGER DEFAULT 0',
            'lembrete_24h_enviado':'INTEGER DEFAULT 0','lembrete_2h_enviado':'INTEGER DEFAULT 0'
        }.items():
            if not column_exists(db, 'agendamentos', col):
                db.execute(f'ALTER TABLE agendamentos ADD COLUMN {col} {typ}')
        db.execute('''CREATE TABLE IF NOT EXISTS avaliacoes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            agendamento_id INTEGER,
            codigo TEXT,
            nome TEXT,
            estrelas INTEGER NOT NULL,
            comentario TEXT,
            criado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )''')
        db.execute('''CREATE TABLE IF NOT EXISTS automacoes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            agendamento_id INTEGER,
            tipo TEXT NOT NULL,
            canal TEXT NOT NULL,
            destino TEXT,
            mensagem TEXT,
            status TEXT DEFAULT 'pendente',
            criado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )''')
        db.execute('''CREATE TABLE IF NOT EXISTS backups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            arquivo TEXT NOT NULL,
            criado_em TEXT DEFAULT CURRENT_TIMESTAMP
        )''')
        for r in db.execute('SELECT id FROM agendamentos WHERE codigo IS NULL OR codigo = ""').fetchall():
            db.execute('UPDATE agendamentos SET codigo = ? WHERE id = ?', (f'AWZ-{r["id"]:05d}-{secrets.token_hex(2).upper()}', r['id']))
        db.commit()
    print('✅ Banco de dados inicializado.')

def send_email(to, subject, body):
    host = os.environ.get('SMTP_HOST')
    user = os.environ.get('SMTP_USER')
    pwd = os.environ.get('SMTP_PASS')
    sender = os.environ.get('SMTP_FROM', user or 'contato@awziondigital.com.br')
    if not host or not user or not pwd:
        return False
    msg = EmailMessage()
    msg['From'], msg['To'], msg['Subject'] = sender, to, subject
    msg.set_content(body)
    port = int(os.environ.get('SMTP_PORT', '587'))
    with smtplib.SMTP(host, port) as s:
        s.starttls(); s.login(user, pwd); s.send_message(msg)
    return True

def log_automation(db, ag_id, tipo, canal, destino, mensagem, status='registrado'):
    db.execute('INSERT INTO automacoes (agendamento_id,tipo,canal,destino,mensagem,status) VALUES (?,?,?,?,?,?)',
               (ag_id, tipo, canal, destino, mensagem, status))

def public_agendamento(row):
    d = dict(row)
    for k in ['email']:
        d.pop(k, None)
    return d


# ────────────────────────────────────────────
# PÁGINAS DO SISTEMA (frontend)
# ────────────────────────────────────────────
@app.route('/')
def home_page():
    return send_from_directory('.', 'index.html')

@app.route('/admin')
def admin_page():
    return send_from_directory('.', 'admin.html')

@app.route('/admin.html')
def admin_html():
    return send_from_directory('.', 'admin.html')

@app.route('/index.html')
def index_html():
    return send_from_directory('.', 'index.html')

@app.route('/<path:filename>')
def static_files(filename):
    allowed = {'style.css', 'script.js', 'admin.css', 'admin.js'}
    if filename in allowed:
        return send_from_directory('.', filename)
    return jsonify({'erro': 'Arquivo ou rota não encontrada'}), 404

@app.route('/api/admin/login', methods=['POST'])
def login():
    ip = request.remote_addr or 'local'
    now = datetime.now()
    attempts = LOGIN_ATTEMPTS.get(ip, [])
    attempts = [t for t in attempts if now - t < timedelta(minutes=15)]
    if len(attempts) >= 5:
        return jsonify({'error': 'Muitas tentativas. Aguarde 15 minutos.'}), 429
    data = request.json or {}
    ok = data.get('usuario') == ADMIN_USER and verify_password(data.get('senha',''), admin_hash())
    if ok:
        LOGIN_ATTEMPTS.pop(ip, None)
        return jsonify({'token': create_token(ADMIN_USER), 'msg': 'Login realizado com sucesso'})
    attempts.append(now); LOGIN_ATTEMPTS[ip] = attempts
    return jsonify({'error': 'Credenciais inválidas'}), 401

@app.route('/api/admin/logout', methods=['POST'])
@require_auth
def logout():
    return jsonify({'msg': 'Logout realizado'})

@app.route('/api/agendamentos', methods=['POST'])
def criar_agendamento():
    d = request.json or {}
    for campo in ['nome', 'email', 'telefone', 'servico']:
        if not d.get(campo):
            return jsonify({'error': f'Campo obrigatório: {campo}'}), 400
    codigo = f'AWZ-{datetime.now().strftime("%y%m")}-{secrets.token_hex(3).upper()}'
    with get_db() as db:
        cur = db.execute('''INSERT INTO agendamentos (codigo,nome,email,telefone,pais,servico,horario,data_agendada,mensagem)
            VALUES (?,?,?,?,?,?,?,?,?)''',
            (codigo, d['nome'], d['email'], d['telefone'], d.get('pais','brasil'), d['servico'], d.get('horario',''), d.get('data_agendada',''), d.get('mensagem','')))
        ag_id = cur.lastrowid
        msg = f"{CONFIRM_MSG}\n\nCódigo do agendamento: {codigo}"
        email_status = 'registrado'
        try:
            email_status = 'enviado' if send_email(d['email'], 'Agendamento recebido — AWZION Digital', msg) else 'smtp_nao_configurado'
        except Exception:
            email_status = 'erro_email'
        log_automation(db, ag_id, 'confirmacao', 'email', d['email'], msg, email_status)
        log_automation(db, ag_id, 'confirmacao', 'whatsapp', d['telefone'], msg, 'link_disponivel')
        db.execute('UPDATE agendamentos SET confirmado_msg_enviado=1 WHERE id=?', (ag_id,))
        db.commit()
    return jsonify({'id': ag_id, 'codigo': codigo, 'msg': 'Agendamento criado com sucesso!', 'confirmacao': CONFIRM_MSG}), 201

@app.route('/api/cliente/agendamento/<codigo>', methods=['GET'])
def consultar_cliente(codigo):
    with get_db() as db:
        row = db.execute('SELECT * FROM agendamentos WHERE codigo=?', (codigo,)).fetchone()
    if not row: return jsonify({'error':'Código não encontrado'}), 404
    return jsonify(public_agendamento(row))

@app.route('/api/cliente/agendamento/<codigo>', methods=['PATCH'])
def alterar_cliente(codigo):
    d = request.json or {}
    status = d.get('status')
    if status and status not in ['cancelado','pendente']:
        return jsonify({'error':'Status permitido: cancelado ou pendente'}), 400
    with get_db() as db:
        row = db.execute('SELECT * FROM agendamentos WHERE codigo=?', (codigo,)).fetchone()
        if not row: return jsonify({'error':'Código não encontrado'}), 404
        fields, vals = [], []
        if 'data_agendada' in d: fields.append('data_agendada=?'); vals.append(d.get('data_agendada',''))
        if 'horario' in d: fields.append('horario=?'); vals.append(d.get('horario',''))
        if status: fields.append('status=?'); vals.append(status)
        if not fields: return jsonify({'error':'Nada para atualizar'}), 400
        fields.append('atualizado_em=?'); vals.append(datetime.now().isoformat()); vals.append(codigo)
        db.execute(f'UPDATE agendamentos SET {", ".join(fields)} WHERE codigo=?', vals); db.commit()
    return jsonify({'msg':'Agendamento atualizado com sucesso'})

@app.route('/api/avaliacoes', methods=['POST'])
def criar_avaliacao():
    d = request.json or {}
    estrelas = int(d.get('estrelas') or 0)
    if estrelas < 1 or estrelas > 5: return jsonify({'error':'Use 1 a 5 estrelas'}), 400
    with get_db() as db:
        ag = None
        if d.get('codigo'):
            ag = db.execute('SELECT * FROM agendamentos WHERE codigo=?', (d['codigo'],)).fetchone()
        db.execute('INSERT INTO avaliacoes (agendamento_id,codigo,nome,estrelas,comentario) VALUES (?,?,?,?,?)',
                   (ag['id'] if ag else None, d.get('codigo',''), d.get('nome') or (ag['nome'] if ag else ''), estrelas, d.get('comentario','')))
        db.commit()
    return jsonify({'msg':'Obrigado pela avaliação!'})

@app.route('/api/avaliacoes', methods=['GET'])
def listar_avaliacoes_publicas():
    with get_db() as db:
        rows = db.execute('SELECT nome, estrelas, comentario, criado_em FROM avaliacoes ORDER BY criado_em DESC LIMIT 10').fetchall()
        media = db.execute('SELECT AVG(estrelas), COUNT(*) FROM avaliacoes').fetchone()
    return jsonify({'media': round(media[0] or 0, 1), 'total': media[1], 'avaliacoes':[dict(r) for r in rows]})

@app.route('/api/admin/agendamentos', methods=['GET'])
@require_auth
def listar_agendamentos():
    status, busca = request.args.get('status'), request.args.get('busca','')
    pagina, por_pag = int(request.args.get('pagina',1)), int(request.args.get('por_pagina',20))
    q, params = 'SELECT * FROM agendamentos WHERE 1=1', []
    if status: q += ' AND status=?'; params.append(status)
    if busca: q += ' AND (nome LIKE ? OR email LIKE ? OR telefone LIKE ? OR codigo LIKE ?)'; params += [f'%{busca}%']*4
    with get_db() as db:
        total = db.execute(q.replace('SELECT *','SELECT COUNT(*)'), params).fetchone()[0]
        rows = db.execute(q + ' ORDER BY COALESCE(data_agendada, criado_em) DESC LIMIT ? OFFSET ?', params + [por_pag, (pagina-1)*por_pag]).fetchall()
    return jsonify({'total':total,'pagina':pagina,'por_pagina':por_pag,'agendamentos':[dict(r) for r in rows]})

@app.route('/api/admin/agendamentos/<int:ag_id>', methods=['PATCH'])
@require_auth
def atualizar_agendamento(ag_id):
    d = request.json or {}; allowed = ['pendente','confirmado','cancelado','concluido']
    with get_db() as db:
        if not db.execute('SELECT id FROM agendamentos WHERE id=?',(ag_id,)).fetchone(): return jsonify({'error':'Agendamento não encontrado'}), 404
        fields, vals = [], []
        for c in ['status','mensagem','horario','data_agendada']:
            if c in d:
                if c == 'status' and d[c] not in allowed: return jsonify({'error':'Status inválido'}), 400
                fields.append(f'{c}=?'); vals.append(d[c])
        if not fields: return jsonify({'error':'Nada para atualizar'}), 400
        fields.append('atualizado_em=?'); vals.append(datetime.now().isoformat()); vals.append(ag_id)
        db.execute(f'UPDATE agendamentos SET {", ".join(fields)} WHERE id=?', vals); db.commit()
    return jsonify({'msg':'Atualizado com sucesso'})

@app.route('/api/admin/agendamentos/<int:ag_id>', methods=['DELETE'])
@require_auth
def excluir_agendamento(ag_id):
    with get_db() as db:
        db.execute('DELETE FROM agendamentos WHERE id=?', (ag_id,)); db.commit()
    return jsonify({'msg':'Excluído com sucesso'})

@app.route('/api/admin/calendar', methods=['GET'])
@require_auth
def calendar_events():
    with get_db() as db:
        rows = db.execute("SELECT * FROM agendamentos WHERE data_agendada IS NOT NULL AND data_agendada != ''").fetchall()
    events=[]
    for r in rows:
        events.append({'id':r['id'], 'title':f"{r['nome']} • {r['servico']}", 'start':r['data_agendada'], 'extendedProps':dict(r), 'className':f"fc-{r['status']}"})
    return jsonify(events)

@app.route('/api/admin/horarios-ocupados', methods=['GET'])
@require_auth
def horarios_ocupados():
    dia = request.args.get('dia', datetime.now().strftime('%Y-%m-%d'))
    with get_db() as db:
        rows = db.execute("SELECT id,nome,servico,data_agendada,status FROM agendamentos WHERE data_agendada LIKE ? AND status != 'cancelado'", (f'{dia}%',)).fetchall()
    return jsonify([dict(r) for r in rows])

@app.route('/api/admin/dashboard', methods=['GET'])
@require_auth
def dashboard():
    hoje, mes = datetime.now().strftime('%Y-%m-%d'), datetime.now().strftime('%Y-%m')
    with get_db() as db:
        total = db.execute('SELECT COUNT(*) FROM agendamentos').fetchone()[0]
        hoje_count = db.execute('SELECT COUNT(*) FROM agendamentos WHERE criado_em LIKE ?', (f'{hoje}%',)).fetchone()[0]
        mes_count = db.execute('SELECT COUNT(*) FROM agendamentos WHERE criado_em LIKE ?', (f'{mes}%',)).fetchone()[0]
        counts = {s: db.execute('SELECT COUNT(*) FROM agendamentos WHERE status=?',(s,)).fetchone()[0] for s in ['pendente','confirmado','cancelado','concluido']}
        clientes = db.execute('SELECT COUNT(DISTINCT telefone) FROM agendamentos').fetchone()[0]
        por_servico = db.execute('SELECT servico, COUNT(*) total FROM agendamentos GROUP BY servico ORDER BY total DESC').fetchall()
        por_mes = db.execute("SELECT strftime('%Y-%m', criado_em) mes, COUNT(*) total FROM agendamentos WHERE criado_em >= date('now','-12 months') GROUP BY mes ORDER BY mes").fetchall()
        por_pais = db.execute('SELECT pais, COUNT(*) total FROM agendamentos GROUP BY pais').fetchall()
        recentes = db.execute('SELECT * FROM agendamentos ORDER BY criado_em DESC LIMIT 5').fetchall()
        media = db.execute('SELECT AVG(estrelas), COUNT(*) FROM avaliacoes').fetchone()
    receita = sum(SERVICE_PRICES.get(r['servico'], 500) * r['total'] for r in por_servico)
    return jsonify({'totais': {'total':total,'hoje':hoje_count,'mes':mes_count,'pendentes':counts['pendente'],'confirmados':counts['confirmado'],'cancelados':counts['cancelado'],'concluidos':counts['concluido'],'clientes_unicos':clientes,'receita_estimada':receita,'avaliacao_media':round(media[0] or 0,1),'avaliacoes_total':media[1]}, 'por_servico':[dict(r) for r in por_servico], 'top_servicos':[dict(r) for r in por_servico[:5]], 'por_mes':[dict(r) for r in por_mes], 'por_pais':[dict(r) for r in por_pais], 'recentes':[dict(r) for r in recentes]})

@app.route('/api/admin/export/pdf', methods=['GET'])
@require_auth
def export_pdf():
    with get_db() as db:
        rows = db.execute('SELECT * FROM agendamentos ORDER BY criado_em DESC').fetchall()
    html = '<html><head><meta charset="utf-8"><title>Relatório AWZION</title><style>body{font-family:Arial}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ddd;padding:8px}th{background:#111;color:#d6a63a}</style></head><body><h1>Relatório de Agendamentos AWZION</h1><p>Use Ctrl+P e salve como PDF.</p><table><tr><th>Código</th><th>Nome</th><th>Serviço</th><th>Status</th><th>Data</th></tr>'
    for r in rows: html += f'<tr><td>{r["codigo"]}</td><td>{r["nome"]}</td><td>{r["servico"]}</td><td>{r["status"]}</td><td>{r["criado_em"]}</td></tr>'
    html += '</table></body></html>'
    return Response(html, mimetype='text/html')

@app.route('/api/admin/backups', methods=['POST'])
@require_auth
def criar_backup():
    os.makedirs(BACKUP_DIR, exist_ok=True)
    name = f'backup-awzion-{datetime.now().strftime("%Y%m%d-%H%M%S")}.db'
    path = os.path.join(BACKUP_DIR, name)
    shutil.copy2(DB_PATH, path)
    with get_db() as db:
        db.execute('INSERT INTO backups (arquivo) VALUES (?)', (path,)); db.commit()
    return jsonify({'msg':'Backup criado com sucesso','arquivo':path})

@app.route('/api/admin/automacoes/processar', methods=['POST'])
@require_auth
def processar_lembretes():
    now = datetime.now(); enviados = []
    with get_db() as db:
        rows = db.execute("SELECT * FROM agendamentos WHERE data_agendada IS NOT NULL AND data_agendada != '' AND status != 'cancelado'").fetchall()
        for r in rows:
            try: dt = datetime.fromisoformat(r['data_agendada'].replace('Z',''))
            except Exception: continue
            diff = dt - now
            for campo, tipo, alvo in [('lembrete_24h_enviado','lembrete_24h', timedelta(hours=24)), ('lembrete_2h_enviado','lembrete_2h', timedelta(hours=2))]:
                if not r[campo] and timedelta(minutes=0) <= diff <= alvo:
                    msg = f'Lembrete AWZION: seu atendimento está marcado para {dt.strftime("%d/%m/%Y %H:%M")}. Código: {r["codigo"]}'
                    log_automation(db, r['id'], tipo, 'whatsapp/email', r['telefone'], msg, 'registrado')
                    db.execute(f'UPDATE agendamentos SET {campo}=1 WHERE id=?', (r['id'],)); enviados.append({'id':r['id'],'tipo':tipo})
        db.commit()
    return jsonify({'processados': enviados})

if __name__ == '__main__':
    init_db()
    print('🚀 Awzion Digital API rodando em http://localhost:5000')
    app.run(debug=True, port=5000)
