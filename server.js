require('dotenv').config();
const express = require('express');
const axios = require('axios');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const ACCESS_KEY = (process.env.ACCESS_KEY || '').trim();
const SECRET_KEY = (process.env.SECRET_KEY || '').trim();

if (!ACCESS_KEY || !SECRET_KEY) {
  console.error('Missing ACCESS_KEY or SECRET_KEY in .env');
  process.exit(1);
}

const kamatera = axios.create({
  baseURL: 'https://cloudcli.cloudwm.com',
  headers: {
    AuthClientId: ACCESS_KEY,
    AuthSecret: SECRET_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  timeout: 30000,
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function handleError(res, err, fallback) {
  const status = err.response?.status || 500;
  const data = err.response?.data;
  const message =
    (typeof data === 'string' && data) ||
    data?.message ||
    err.message ||
    fallback;
  console.error(`[Kamatera] ${fallback}:`, status, data || err.message);
  res.status(status).json({ error: message, details: data || null });
}

function extractIp(detail) {
  const nets = detail?.networks;
  if (!Array.isArray(nets)) return null;
  for (const net of nets) {
    const ips = net?.ips;
    if (Array.isArray(ips) && ips.length > 0) return ips[0];
  }
  return null;
}

app.get('/api/servers', async (_req, res) => {
  try {
    const { data: servers } = await kamatera.get('/service/servers');
    const enriched = await Promise.all(
      (servers || []).map(async (s) => {
        try {
          const { data: detail } = await kamatera.post('/service/server/info', { id: s.id });
          const d = Array.isArray(detail) ? detail[0] : detail;
          return { id: s.id, name: s.name, power: s.power, ip: extractIp(d) };
        } catch {
          return { id: s.id, name: s.name, power: s.power, ip: null };
        }
      })
    );
    res.json(enriched);
  } catch (err) {
    handleError(res, err, 'Failed to list servers');
  }
});

async function powerAction(action, body) {
  return kamatera.post(`/service/server/${action}`, body);
}

function buildBody(req) {
  const { id, name } = req.body || {};
  if (!id && !name) return null;
  return id ? { id } : { name };
}

app.post('/api/servers/poweron', async (req, res) => {
  const body = buildBody(req);
  if (!body) return res.status(400).json({ error: 'id or name required' });
  try {
    const { data } = await powerAction('poweron', body);
    res.json({ ok: true, result: data });
  } catch (err) {
    handleError(res, err, 'Failed to power on server');
  }
});

app.post('/api/servers/poweroff', async (req, res) => {
  const body = buildBody(req);
  if (!body) return res.status(400).json({ error: 'id or name required' });
  try {
    const { data } = await powerAction('poweroff', body);
    res.json({ ok: true, result: data });
  } catch (err) {
    handleError(res, err, 'Failed to power off server');
  }
});

app.post('/api/servers/reboot', async (req, res) => {
  const body = buildBody(req);
  if (!body) return res.status(400).json({ error: 'id or name required' });
  try {
    const { data } = await powerAction('reboot', body);
    res.json({ ok: true, result: data });
  } catch (err) {
    handleError(res, err, 'Failed to reboot server');
  }
});

app.listen(PORT, () => {
  console.log(`Kamatera control panel running on http://localhost:${PORT}`);
});
