// Run with: node --test test/lead-invite.test.js
// The meeting invitation: emailed with CRM's Send Mail API through the SDK's zrc client, then recorded in a note.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function setup(o = {}) {
  const calls = { mail: [], notes: [], updates: [] };
  const ZOHO = { CRM: { API: {
    getRecord: async () => ({ data: [{ id: 'M1', Event_Title: 'Intro call', Start_DateTime: '2026-12-01T10:00:00+05:30', End_DateTime: '2026-12-01T10:30:00+05:30', Participants: o.participants || [] }] }),
    updateRecord: async x => { calls.updates.push(x.APIData); return { data: [{ code: 'SUCCESS' }] }; },
    addNotes: async x => { calls.notes.push(x); return { data: [{ code: o.noteFails ? 'ERROR' : 'SUCCESS', message: 'note error' }] }; }
  } } };
  const zrc = o.noZrc ? undefined : { post: async (url, body) => {
    calls.mail.push({ url, body });
    if (o.mailFails) { const e = new Error('Request failed'); e.response = { data: { data: [{ code: 'INVALID_DATA', message: 'the from address is not verified', details: { api_name: 'from' } }] } }; throw e; }
    if (o.crmRefuses) return { data: { data: [{ code: 'INVALID_DATA', message: o.crmRefuses }] } };
    return { data: { data: [{ code: 'SUCCESS' }] } };
  } };
  calls.backup = [];
  const fetch = async (url, init) => {
    calls.backup.push({ url, body: JSON.parse(init.body) });
    const answer = o.backup || { status: 200, body: { ok: true, messageId: '<m1@test>' } };
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => answer.body };
  };
  const ctx = { ZOHO, zrc, console, fetch, location: o.location || { hostname: '127.0.0.1', origin: 'https://127.0.0.1:5000' },
    AbortController, setTimeout, clearTimeout };
  ctx.BefreeConfig = Object.assign({}, require('../app/js/config.js'), o.config);
  ctx.BefreeRules = require('../app/js/rules.js');
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/js/crm.js'), 'utf8'), ctx);
  const v = { user: { email: 'sam@befree.example', label: 'Sam' }, contact: Object.assign({ id: 'L1', name: 'Jo Person', email: 'jo@acme.com.au', optedOut: !!o.optedOut }, o.contact) };
  return { crm: ctx.BefreeCrm, v, calls };
}

test('emails the invitation with CRM Send Mail, adds the lead to the meeting, then saves the note', async () => {
  const { crm, v, calls } = setup();
  await crm.invite(v, { id: 'M1', start: '2026-12-01T10:00:00+05:30' });
  assert.equal(calls.updates.length, 1, 'lead added as a participant');
  assert.equal(calls.updates[0].$send_notification, false, 'no second email from Zoho');
  assert.equal(calls.mail.length, 1);
  assert.equal(calls.mail[0].url, '/crm/v7/Leads/L1/actions/send_mail');
  const mail = calls.mail[0].body.data[0];
  assert.deepEqual(mail.from, { user_name: 'Sam', email: 'sam@befree.example' });
  assert.deepEqual(mail.to, [{ user_name: 'Jo Person', email: 'jo@acme.com.au' }]);
  assert.match(mail.subject, /^Meeting invitation: Intro call on /);
  assert.equal(mail.mail_format, 'html');
  assert.equal(calls.notes.length, 1);
  assert.equal(calls.notes[0].Title, 'Meeting invitation sent', 'the note that unlocks Convert to Deal');
});

test('a lead already on the meeting is not added again', async () => {
  const { crm, v, calls } = setup({ participants: [{ id: 'P1', type: 'lead', participant: { id: 'L1' } }] });
  await crm.invite(v, { id: 'M1' });
  assert.equal(calls.updates.length, 0);
  assert.equal(calls.mail.length, 1);
});

test('nothing is sent to an opted-out lead or a lead with no email', async () => {
  const opted = setup({ optedOut: true });
  await assert.rejects(opted.crm.invite(opted.v, { id: 'M1' }), /^Error: This lead has opted out of emails\. Invitation not sent\.$/);
  assert.equal(opted.calls.mail.length, 0);
  const blank = setup();
  blank.v.contact.email = '';
  await assert.rejects(blank.crm.invite(blank.v, { id: 'M1' }), /^Error: This lead has no email address\.$/);
  assert.equal(blank.calls.mail.length, 0);
  assert.equal(opted.calls.backup.length + blank.calls.backup.length, 0, 'the backup server is never used for them');
});

test('CRM refuses and the backup server is not set up: both reasons shown, no note (Case D)', async () => {
  const { crm, v, calls } = setup({ mailFails: true, backup: { status: 503, body: { ok: false, error: 'the backup mail server is not set up (missing SMTP_HOST, SMTP_PASS)' } } });
  await assert.rejects(crm.invite(v, { id: 'M1' }),
    /^Error: Invitation could not be sent: CRM said "the from address is not verified \(from\)", and the backup mail server is not set up \(missing SMTP_HOST, SMTP_PASS\)\.$/);
  assert.equal(calls.backup.length, 1);
  assert.equal(calls.notes.length, 0, 'the lead stays locked');
});

test('a note that cannot be saved says the email already went out', async () => {
  const { crm, v } = setup({ noteFails: true });
  await assert.rejects(crm.invite(v, { id: 'M1' }), /email was sent to jo@acme\.com\.au, but the note .* not saved/);
});

/* ---------- Always send unless opted out: CRM first, then the backup mail server ---------- */

test('Case A: a normal lead is sent through CRM; the note names the channel; the backup server is not used', async () => {
  const { crm, v, calls } = setup();
  const r = await crm.invite(v, { id: 'M1' });
  assert.deepEqual(Object.assign({}, r), { to: 'jo@acme.com.au', via: 'Zoho CRM' });
  assert.equal(calls.backup.length, 0);
  assert.match(calls.notes[0].Content, /^Meeting invitation sent to jo@acme\.com\.au via Zoho CRM on \d{1,2} \w{3} \d{4}, \d{2}:\d{2}$/);
});

test('Case B: CRM blocks the address; the same email goes through the backup server; note added', async () => {
  const blocked = 'Sorry, we are unable to send the email because all addresses in the recipient list are blocked.';
  const { crm, v, calls } = setup({ crmRefuses: blocked });
  const r = await crm.invite(v, { id: 'M1' });
  assert.deepEqual(Object.assign({}, r), { to: 'jo@acme.com.au', via: 'SMTP fallback' });
  assert.equal(calls.backup.length, 1);
  assert.equal(calls.backup[0].url, 'https://127.0.0.1:5000/api/send-invitation', 'the local zet server when no URL is set');
  const sent = calls.backup[0].body, tried = calls.mail[0].body.data[0];
  assert.equal(sent.leadId, 'L1');
  assert.equal(sent.to, 'jo@acme.com.au');
  assert.equal(sent.subject, tried.subject, 'same subject as the CRM email');
  assert.equal(sent.html, tried.content, 'same body as the CRM email');
  assert.equal(sent.replyTo, 'sam@befree.example');
  assert.equal(calls.notes[0].Title, 'Meeting invitation sent', 'the note that unlocks Convert to Deal');
  assert.match(calls.notes[0].Content, /^Meeting invitation sent to jo@acme\.com\.au via SMTP fallback on /);
});

test('the configured backup URL and sender are used; inside CRM with no URL there is no backup', async () => {
  const set = setup({ crmRefuses: 'blocked', config: { mailFallbackUrl: 'https://mail.example.com/api/send-invitation', inviteFrom: 'invites@befree.example' },
    location: { hostname: 'abc.zappsusercontent.com', origin: 'https://abc.zappsusercontent.com' } });
  await set.crm.invite(set.v, { id: 'M1' });
  assert.equal(set.calls.mail[0].body.data[0].from.email, 'invites@befree.example');
  assert.equal(set.calls.backup[0].url, 'https://mail.example.com/api/send-invitation');
  const none = setup({ crmRefuses: 'blocked', location: { hostname: 'abc.zappsusercontent.com', origin: 'https://abc.zappsusercontent.com' } });
  await assert.rejects(none.crm.invite(none.v, { id: 'M1' }), /Invitation could not be sent: CRM said "blocked", and no backup mail server is set up/);
  assert.equal(none.calls.backup.length, 0);
  assert.equal(none.calls.notes.length, 0);
});

test('Case C: Email_Opt_Out or CRM unsubscribe stops it; a CRM opt-out answer is never retried by the backup', async () => {
  const unsub = setup({ contact: { unsubscribed: true } });
  await assert.rejects(unsub.crm.invite(unsub.v, { id: 'M1' }), /^Error: This lead has opted out of emails\. Invitation not sent\.$/);
  assert.equal(unsub.calls.mail.length + unsub.calls.backup.length + unsub.calls.notes.length, 0);
  const crmSays = setup({ crmRefuses: 'The recipient has opted out of email' });
  await assert.rejects(crmSays.crm.invite(crmSays.v, { id: 'M1' }), /opted out of emails\. Invitation not sent/);
  assert.equal(crmSays.calls.backup.length, 0);
  assert.equal(crmSays.calls.notes.length, 0);
});

test('no Email: the Secondary_Email gets the invitation', async () => {
  const { crm, v, calls } = setup({ contact: { email: '', secondaryEmail: 'jo.alt@acme.com.au' } });
  const r = await crm.invite(v, { id: 'M1' });
  assert.equal(r.to, 'jo.alt@acme.com.au');
  assert.equal(calls.mail[0].body.data[0].to[0].email, 'jo.alt@acme.com.au');
});
