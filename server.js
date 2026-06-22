// server.js
// Backend para Push Notifications reais (funciona mesmo com o site fechado)

const express = require('express');
const cors = require('cors');
const webpush = require('web-push');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// ── VAPID KEYS (já geradas e prontas pra usar) ──
const VAPID_PUBLIC_KEY = 'BDZfhcMsCWUN0dcPQBluBsm3OqfWMNlpOn7rryg1hWwVjB8xaBrT_QnnrzSyz8u90A0lGDWHJ2l8YNKzXnTg-pY';
const VAPID_PRIVATE_KEY = 'O41U7-EARqVSgQw1Gdjp5_b4nce00Ie3We4Kt0hWae4';

webpush.setVapidDetails(
  'mailto:contato@fiquerico.shop', // troque pelo seu e-mail real
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

// ── ARMAZENAMENTO DE SUBSCRIPTIONS ──
// Em produção, troque isso por um banco de dados (Postgres, MongoDB, etc).
// Aqui usamos um arquivo JSON simples só para funcionar de imediato.
const DB_FILE = path.join(__dirname, 'subscriptions.json');

function loadSubscriptions() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  } catch {
    return [];
  }
}

function saveSubscriptions(subs) {
  fs.writeFileSync(DB_FILE, JSON.stringify(subs, null, 2));
}

let subscriptions = loadSubscriptions();

// ── ROTAS ──

// Expõe a public key pro frontend (evita hardcodar duas vezes)
app.get('/vapid-public-key', (req, res) => {
  res.json({ publicKey: VAPID_PUBLIC_KEY });
});

// Salva a inscrição de um usuário
app.post('/subscribe', (req, res) => {
  const subscription = req.body;

  if (!subscription || !subscription.endpoint) {
    return res.status(400).json({ error: 'Subscription inválida' });
  }

  const exists = subscriptions.some(s => s.endpoint === subscription.endpoint);
  if (!exists) {
    subscriptions.push(subscription);
    saveSubscriptions(subscriptions);
  }

  console.log(`📩 Total de inscritos: ${subscriptions.length}`);
  res.status(201).json({ message: 'Inscrito com sucesso!' });
});

// Remove a inscrição (ex: usuário desativou as notificações)
app.post('/unsubscribe', (req, res) => {
  const { endpoint } = req.body;
  subscriptions = subscriptions.filter(s => s.endpoint !== endpoint);
  saveSubscriptions(subscriptions);
  res.json({ message: 'Desinscrito com sucesso!' });
});

// Envia notificação push pra todos os inscritos
app.post('/send-notification', async (req, res) => {
  const { title, body, url } = req.body;

  const payload = JSON.stringify({
    title: title || 'MyApp',
    body: body || 'Nova notificação!',
    url: url || '/'
  });

  let sent = 0;
  let removed = 0;

  const results = await Promise.allSettled(
    subscriptions.map(sub => webpush.sendNotification(sub, payload))
  );

  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      sent++;
    } else {
      // Subscription expirada ou inválida (410/404) -> remove
      const statusCode = result.reason?.statusCode;
      if (statusCode === 410 || statusCode === 404) {
        subscriptions[i] = null;
        removed++;
      } else {
        console.log('Erro ao enviar:', result.reason?.body || result.reason);
      }
    }
  });

  if (removed > 0) {
    subscriptions = subscriptions.filter(Boolean);
    saveSubscriptions(subscriptions);
  }

  res.json({ message: `Enviado para ${sent} inscrito(s). ${removed} removido(s) por expiração.` });
});

// Quantos inscritos existem agora
app.get('/subscribers-count', (req, res) => {
  res.json({ count: subscriptions.length });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Servidor rodando na porta ${PORT}`));
