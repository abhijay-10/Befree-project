// Run with: node --test test/lead-task-assign.test.js
// Tasks card "Assign to": the BDE or BDM mapped to the client's country (config.js users).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const R = require('../app/js/rules.js');

test('the country\'s BDE or BDM is picked from the existing mapping', () => {
  assert.deepEqual(R.getAssigneeByCountry('UK', 'BDM').user, { name: 'Sam', role: 'BDM', country: 'UK' });
  assert.equal(R.getAssigneeByCountry('UK', 'BDE').user.name, 'Tina');
  assert.equal(R.getAssigneeByCountry('US', 'BDM').user.name, 'Brad');
  assert.equal(R.getAssigneeByCountry('US', 'BDE').user.name, 'Cooper');
  assert.equal(R.getAssigneeByCountry('AU', 'BDM').user.name, 'Ross');
  assert.equal(R.getAssigneeByCountry('au', 'BDE').user.name, 'Rick', 'case does not matter');
});

test('edge cases: no country, a country with nobody mapped, no role', () => {
  assert.deepEqual(R.getAssigneeByCountry('', 'BDM'), { error: 'Client country is missing.' });
  assert.deepEqual(R.getAssigneeByCountry(null, 'BDE'), { error: 'Client country is missing.' });
  assert.deepEqual(R.getAssigneeByCountry('India', 'BDM'), { error: 'No BDE/BDM mapped for this country.' });
  assert.deepEqual(R.getAssigneeByCountry('UK', ''), { error: 'No BDE/BDM mapped for this country.' });
});

function crm(rows) {
  const writes = [];
  const ZOHO = { CRM: { API: {
    insertRecord: async x => { writes.push(x); return { data: [{ code: 'SUCCESS', details: { id: 'T1' } }] }; }
  } } };
  const ctx = { ZOHO, console, location: { hostname: '127.0.0.1' }, setTimeout, clearTimeout };
  ctx.BefreeConfig = Object.assign({}, require('../app/js/config.js'));
  ctx.BefreeRules = R;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/js/crm.js'), 'utf8'), ctx);
  return { db: ctx.BefreeCrm, writes };
}
const lead = { isLead: true, contact: { id: 'L1', name: 'Jo' } };

test('the task is saved with the existing create-task call, naming who it is for', async () => {
  const { db, writes } = crm();
  await db.addTask(lead, 'Send proposal', '2026-12-05', R.getAssigneeByCountry('UK', 'BDM').user);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].Entity, 'Tasks');
  assert.deepEqual(writes[0].APIData, { What_Id: 'L1', $se_module: 'Leads', Subject: 'Send proposal', Due_Date: '2026-12-05', Status: 'Not Started', Description: 'Assigned to: Sam (BDM)' });
});

test('without an assignee the task is saved exactly as before', async () => {
  const { db, writes } = crm();
  await db.addTask(lead, 'Call back', '2026-12-05');
  assert.deepEqual(writes[0].APIData, { What_Id: 'L1', $se_module: 'Leads', Subject: 'Call back', Due_Date: '2026-12-05', Status: 'Not Started' });
});
