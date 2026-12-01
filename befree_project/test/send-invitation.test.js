// Run with: node --test test/send-invitation.test.js
// The backup mail server (server/send-invitation.js): input checks, settings only from the environment, allowed pages,
// and a real send with nodemailer to a small fake SMTP server on this machine (nothing leaves the computer).
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const http = require('http');
const express = require('express');
const bodyParser = require('body-parser');
const sendInvitation = require('../server/send-invitation');

// A minimal SMTP server that accepts one or more messages and keeps them
function fakeSmtp() {
  const received = [];
  const server = net.createServer(socket => {
    let data = false, buf = '', msg = { rcpt: [], body: '' };
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', chunk => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) !== -1) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === '.') { data = false; received.push(msg); msg = { rcpt: [], body: '' }; socket.write('250 2.0.0 queued\r\n'); }
          else msg.body += line + '\n';
          continue;
        }
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO' || cmd === 'HELO') socket.write('250-fake\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (cmd === 'AUTH') socket.write('235 2.7.0 ok\r\n');
        else if (cmd === 'MAIL') { msg.from = line; socket.write('250 ok\r\n'); }
        else if (cmd === 'RCPT') { msg.rcpt.push(line); socket.write('250 ok\r\n'); }
        else if (cmd === 'DATA') { data = true; socket.write('354 go\r\n'); }
        else if (cmd === 'QUIT') { socket.write('221 bye\r\n'); socket.end(); }
        else socket.write('250 ok\r\n');
      }
    });
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ server, port: server.address().port, received })));
}

function startApp() {
  const app = express();
  app.use(bodyParser.json());
  app.use('/', (req, res, next) => { res.setHeader('Access-Control-Allow-Origin', '*'); next(); }); // as in index.js
  sendInvitation(app);
  return new Promise(done => { const s = app.listen(0, '127.0.0.1', () => done(s)); });
}

function post(server, body, headers = {}, method = 'POST') {
  const data = body === undefined ? '' : JSON.stringify(body);
  return new Promise((done, fail) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/send-invitation', method,
      headers: Object.assign({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }, headers) }, res => {
      let text = ''; res.on('data', c => { text += c; }); res.on('end', () => {
        let json = null; try { json = JSON.parse(text); } catch (e) { /* empty */ }
        done({ status: res.statusCode, json, headers: res.headers });
      });
    });
    req.on('error', fail); req.end(data);
  });
}

const valid = { leadId: '6543210000000123456', to: 'jo@acme.com.au', subject: 'Meeting invitation: Intro call on 1 Dec 2026', html: '<p>Hi Jo,</p><p>You are invited.</p>', replyTo: 'sam@befree.example' };
const KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM', 'ALLOWED_ORIGINS'];
function withEnv(values) { const old = {}; KEYS.forEach(k => { old[k] = process.env[k]; delete process.env[k]; }); Object.assign(process.env, values); return () => KEYS.forEach(k => { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; }); }

test('Case B: sends the email through SMTP (real nodemailer, fake SMTP server) with the given subject and body', async () => {
  const smtp = await fakeSmtp(), app = await startApp();
  const restore = withEnv({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'Befree <invites@befree.example>' });
  try {
    const r = await post(app, valid);
    assert.equal(r.status, 200);
    assert.equal(r.json.ok, true);
    assert.equal(smtp.received.length, 1);
    const m = smtp.received[0];
    assert.match(m.from, /invites@befree\.example/);
    assert.deepEqual(m.rcpt.map(x => x.replace(/^RCPT TO:\s*/i, '')), ['<jo@acme.com.au>']);
    assert.match(m.body, /Subject: Meeting invitation: Intro call on 1 Dec 2026/);
    assert.match(m.body, /Reply-To: sam@befree\.example/);
    assert.match(m.body, /You are invited\./);
  } finally { restore(); app.close(); smtp.server.close(); }
});

test('Case D: SMTP settings missing → 503 with the missing names, nothing sent, the server keeps running', async () => {
  const app = await startApp();
  const restore = withEnv({ SMTP_HOST: 'smtp.example.com' });
  try {
    const r = await post(app, valid);
    assert.equal(r.status, 503);
    assert.equal(r.json.ok, false);
    assert.match(r.json.error, /not set up \(missing SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM\)/);
    assert.equal((await post(app, valid)).status, 503, 'still answering');
  } finally { restore(); app.close(); }
});

test('an SMTP server that refuses gives a short reason (502), never the password', async () => {
  const app = await startApp();
  const restore = withEnv({ SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'u', SMTP_PASS: 'secret-pass', MAIL_FROM: 'x@befree.example' });
  try {
    const r = await post(app, valid);
    assert.equal(r.status, 502);
    assert.match(r.json.error, /^the backup mail server could not send it \(/);
    assert.ok(!JSON.stringify(r.json).includes('secret-pass'));
  } finally { restore(); app.close(); }
});

test('input is checked: email format, required fields, header injection', async () => {
  const app = await startApp();
  const restore = withEnv({});
  try {
    const bad = [
      [{ ...valid, to: 'not-an-email' }, /to is not a valid email/],
      [{ ...valid, to: 'a@b.com, c@d.com' }, /to is not a valid email/],
      [{ ...valid, leadId: '' }, /leadId/],
      [{ ...valid, subject: '' }, /subject/],
      [{ ...valid, subject: 'Hi\r\nBcc: x@y.com' }, /subject/],
      [{ ...valid, html: '' }, /html/],
      [{ ...valid, replyTo: 'nope' }, /replyTo/]
    ];
    for (const [body, why] of bad) {
      const r = await post(app, body);
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.match(r.json.error, why);
    }
  } finally { restore(); app.close(); }
});

test('only the Zoho-hosted widget and the local zet server may call it (CORS)', async () => {
  const app = await startApp();
  const restore = withEnv({});
  try {
    const zoho = await post(app, undefined, { Origin: 'https://123abc.zappsusercontent.com', 'Access-Control-Request-Method': 'POST' }, 'OPTIONS');
    assert.equal(zoho.status, 204);
    assert.equal(zoho.headers['access-control-allow-origin'], 'https://123abc.zappsusercontent.com');
    const other = await post(app, valid, { Origin: 'https://evil.example.com' });
    assert.equal(other.status, 403);
    process.env.ALLOWED_ORIGINS = 'https://crm.mycompany.com';
    assert.equal((await post(app, undefined, { Origin: 'https://crm.mycompany.com' }, 'OPTIONS')).status, 204);
    assert.equal((await post(app, valid, { Origin: 'https://123abc.zappsusercontent.com' })).status, 403, 'the list replaces the defaults');
  } finally { restore(); app.close(); }
});
