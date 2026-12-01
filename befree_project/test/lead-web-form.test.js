// Run with: node --test test/lead-web-form.test.js
// Lead source "Website" is shown as "Web Form"; the one-time migration counts first, then updates.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { load, wrap } = require('./deluge.js');

function leadView(fields) {
  const ZOHO = { CRM: {
    META: { getFields: async () => ({ fields: [{ api_name: 'Last_Name' }] }) },
    CONFIG: { getCurrentUser: async () => ({ users: [{ id: 'U1', full_name: 'Sam', profile: { name: 'BDM' } }] }) },
    API: {
      getRecord: async () => ({ data: [Object.assign({ id: 'L1', Last_Name: 'Person', Company: 'Acme' }, fields)] }),
      getRelatedRecords: async () => ({ data: [] }),
      coql: async () => ({ data: [] })
    }
  } };
  const ctx = { ZOHO, console, location: { hostname: '127.0.0.1' }, setTimeout, clearTimeout };
  ctx.BefreeConfig = Object.assign({}, require('../app/js/config.js'));
  ctx.BefreeRules = require('../app/js/rules.js');
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/js/crm.js'), 'utf8'), ctx);
  return ctx.BefreeCrm.load('L1').then(v => (v.details.find(d => d[0] === 'Lead source') || [])[1]);
}

test('Lead details show Web Form for Website, Web Form and the website enquiry form', async () => {
  assert.equal(await leadView({ Lead_Source: 'Website' }), 'Web Form', 'old value');
  assert.equal(await leadView({ Lead_Source: 'Web Form' }), 'Web Form');
  assert.equal(await leadView({ Lead_Source: 'web-form' }), 'Web Form');
  assert.equal(await leadView({ Description: 'Services requested (1): Tax' }), 'Web Form', 'enquiry form text, no source');
});

test('other lead sources are not changed', async () => {
  assert.equal(await leadView({ Lead_Source: 'Email' }), 'Email');
  assert.equal(await leadView({ Lead_Source: 'Google Ads' }), 'Google Ads');
  assert.equal(await leadView({ Lead_Source: 'Webinars' }), 'Webinars');
});

/* ---------- migration (crm_functions/lead_source_web_form.dg) ---------- */
const migrate = load(path.join(__dirname, '../crm_functions/lead_source_web_form.dg'), 'lead_source_web_form', ['mode']);
function world(counts) {
  const updates = [];
  const rows = m => Array.from({ length: counts[m] }, (_, i) => ({ id: m + i, Lead_Source: 'Website' }));
  return { updates, now: new Date(), logs: [], crm: {
    searchRecords(module, criteria, page, per) {
      assert.equal(criteria, '(Lead_Source:equals:Website)');
      return wrap(rows(module).slice((page - 1) * per, page * per));
    },
    updateRecord(module, id, data) { updates.push({ module, id, data: data.toJSON() }); return { get: k => k === 'id' ? id : null }; }
  } };
}

test('dry run counts the records and changes nothing', () => {
  const w = world({ Leads: 450, Deals: 7 });
  const r = migrate(w, 'dry_run');
  assert.deepEqual(r, { mode: 'dry_run', Leads: { will_change: 450 }, Deals: { will_change: 7 } });
  assert.equal(w.updates.length, 0);
});

test('apply updates every counted record to Web Form, nothing else', () => {
  const w = world({ Leads: 3, Deals: 2 });
  const r = migrate(w, 'apply');
  assert.deepEqual(r, { mode: 'apply', Leads: { will_change: 3, saved: 3, failed: [] }, Deals: { will_change: 2, saved: 2, failed: [] } });
  assert.equal(w.updates.length, 5);
  assert.ok(w.updates.every(u => JSON.stringify(u.data) === '{"Lead_Source":"Web Form"}'));
});
