/*
 * POST /api/send-invitation: the backup mail server for the Leads widget's meeting invitation.
 * The widget calls it only when Zoho CRM's Send Mail refuses or fails (for example "all addresses in the recipient
 * list are blocked"). The widget has already checked the opt-out; this server never edits anything in CRM.
 *
 * Body (JSON): { leadId, to, subject, html, replyTo? }  →  { ok: true, messageId } or { ok: false, error }
 * SMTP settings come ONLY from environment variables: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM
 * (see .env.example). ALLOWED_ORIGINS (optional, comma separated) replaces the default list of allowed web pages.
 */
var nodemailer = require('nodemailer');

var SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'];
var EMAIL = /^[^\s@<>()[\]",;:\\]+@[^\s@<>()[\]",;:\\]+\.[^\s@<>()[\]",;:\\]{2,}$/;
// Pages allowed to call this endpoint: the Zoho-hosted widget, and the local zet server
var DEFAULT_ORIGINS = /^https:\/\/([a-z0-9-]+\.)*(zoho\.(com|in|eu|com\.au|jp|com\.cn|ca|sa|uk)|zohocrm\.com|zappsusercontent\.com|zohoplatform\.com|zohostatic\.com)$|^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i;
var RATE_LIMIT = 20, RATE_WINDOW_MS = 15 * 60 * 1000; // per caller: at most 20 sends in 15 minutes
var hits = new Map();

function originAllowed(origin) {
  if (!origin) return true; // same-origin call from the widget served by this server
  var list = (process.env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  return list.length ? list.indexOf(origin) !== -1 : DEFAULT_ORIGINS.test(origin);
}

function smtpConfig() {
  var missing = SMTP_KEYS.filter(function (k) { return !process.env[k]; });
  if (missing.length) return { missing: missing };
  var port = Number(process.env.SMTP_PORT);
  return {
    transport: { host: process.env.SMTP_HOST, port: port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } },
    from: process.env.MAIL_FROM
  };
}

// Returns an error text, or '' when the body is valid
function invalid(b) {
  if (!b || typeof b !== 'object') return 'The request body must be JSON.';
  if (typeof b.leadId !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(b.leadId)) return 'leadId is missing or not valid.';
  if (typeof b.to !== 'string' || b.to.length > 254 || !EMAIL.test(b.to)) return 'to is not a valid email address.';
  if (typeof b.subject !== 'string' || !b.subject.trim() || b.subject.length > 200 || /[\r\n]/.test(b.subject)) return 'subject is missing or not valid.';
  if (typeof b.html !== 'string' || !b.html.trim() || b.html.length > 50000) return 'html is missing or too long.';
  if (b.replyTo !== undefined && b.replyTo !== null && b.replyTo !== '' && (typeof b.replyTo !== 'string' || !EMAIL.test(b.replyTo))) return 'replyTo is not a valid email address.';
  return '';
}

function limited(key) {
  var now = Date.now(), list = (hits.get(key) || []).filter(function (t) { return now - t < RATE_WINDOW_MS; });
  if (list.length >= RATE_LIMIT) { hits.set(key, list); return true; }
  list.push(now);
  hits.set(key, list);
  return false;
}

// A short, safe reason from an SMTP error (never the credentials)
function smtpReason(err) {
  var text = (err && (err.response || err.message)) || 'unknown error';
  return String((err && err.code ? err.code + ': ' : '') + text).split(/\r?\n/)[0].slice(0, 160);
}

module.exports = function sendInvitation(app, options) {
  var createTransport = (options && options.createTransport) || nodemailer.createTransport;

  app.use('/api/send-invitation', function (req, res, next) {
    var origin = req.headers.origin;
    if (!originAllowed(origin)) return res.status(403).json({ ok: false, error: 'This page is not allowed to send invitations.' });
    if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  app.post('/api/send-invitation', async function (req, res) {
    var problem = invalid(req.body);
    if (problem) return res.status(400).json({ ok: false, error: problem });
    if (limited(req.ip || 'unknown')) return res.status(429).json({ ok: false, error: 'Too many invitations sent; try again in a few minutes.' });
    var cfg = smtpConfig();
    if (cfg.missing) return res.status(503).json({ ok: false, error: 'the backup mail server is not set up (missing ' + cfg.missing.join(', ') + ')' });
    var b = req.body;
    try {
      var info = await createTransport(cfg.transport).sendMail({
        from: cfg.from, to: b.to, replyTo: b.replyTo || undefined, subject: b.subject, html: b.html,
        headers: { 'X-Befree-Lead-Id': b.leadId }
      });
      console.log('[send-invitation] lead ' + b.leadId + ': sent to ' + b.to.replace(/^(.).*@/, '$1***@'));
      res.json({ ok: true, messageId: info && info.messageId });
    } catch (err) {
      console.warn('[send-invitation] lead ' + b.leadId + ': ' + smtpReason(err));
      res.status(502).json({ ok: false, error: 'the backup mail server could not send it (' + smtpReason(err) + ')' });
    }
  });
};
