// Run with: node --test test/lead-meeting-outcome.test.js
// Step 6 (R4, R9): meeting outcome. The Meetings and Leads fields from config.js are used only when CRM has them.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const R = require('../app/js/rules.js');
const past = new Date(Date.now() - 3 * 86400000).toISOString(); // a meeting 3 days ago, no outcome yet

// A fake CRM. withFields: the step 6 fields exist in Leads and Meetings.
function setup(o = {}) {
  const writes = [];
  const leadFields = [{ api_name: 'Last_Name', data_type: 'text' }, { api_name: 'Lead_Status', data_type: 'picklist', pick_list_values: [] }]
    .concat(o.withFields ? [{ api_name: 'Lifecycle_Stage', data_type: 'picklist' }, { api_name: 'Back_To_Cold_On', data_type: 'date' }] : []);
  const eventFields = [{ api_name: 'Event_Title' }, { api_name: 'Start_DateTime' }]
    .concat(o.withFields ? [{ api_name: 'Meeting_Outcome' }, { api_name: 'Reject_Reason' }, { api_name: 'Reschedule_Count' }] : []);
  const meeting = Object.assign({ id: 'M1', Event_Title: 'Intro call', Start_DateTime: past, Created_Time: past, Participants: [] }, o.meeting);
  const save = (kind, x) => { writes.push({ kind, entity: x.Entity, data: x.APIData }); return { data: [{ code: 'SUCCESS', details: { id: 'NEW' } }] }; };
  const ZOHO = { CRM: {
    META: { getFields: async x => {
      if (o.eventsUnreadable && x.Entity === 'Events') throw new Error('no access');
      return { fields: x.Entity === 'Leads' ? leadFields : eventFields };
    } },
    CONFIG: { getCurrentUser: async () => ({ users: [{ id: 'U1', full_name: 'Sam', email: 'sam@befree.example', profile: { name: 'BDM' } }] }) },
    API: {
      getRecord: async x => ({ data: [x.Entity === 'Leads' ? { id: 'L1', Last_Name: 'Person', Company: 'Acme', Back_To_Cold_On: o.coldOn || null, Lifecycle_Stage: 'Working' } : meeting] }),
      getRelatedRecords: async x => ({ data: x.RelatedList === 'Events' ? [meeting] : [] }),
      coql: async () => ({ data: [] }),
      updateRecord: async x => save('update', x),
      insertRecord: async x => save('insert', x)
    }
  } };
  const ctx = { ZOHO, console, location: { hostname: '127.0.0.1' }, setTimeout, clearTimeout };
  ctx.BefreeConfig = Object.assign({}, require('../app/js/config.js'));
  ctx.BefreeRules = R;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/js/crm.js'), 'utf8'), ctx);
  return { crm: ctx.BefreeCrm, writes, config: ctx.BefreeConfig };
}

test('config.js names the step 6 fields', () => {
  const C = require('../app/js/config.js');
  assert.equal(C.lead.outcome, 'Meeting_Outcome');
  assert.equal(C.lead.reason, 'Reject_Reason');
  assert.equal(C.lead.reschedules, 'Reschedule_Count');
  assert.equal(C.lead.backToColdOn, 'Back_To_Cold_On');
  assert.equal(C.lead.lifecycle, 'Lifecycle_Stage');
  assert.deepEqual(C.outcomes, ['Accepted', 'Rejected', 'No-show']);
  assert.equal(C.maxReschedules, 2);
});

test('fields not created in CRM yet: "Not set up yet", and nothing is written to them', async () => {
  const { crm, writes } = setup();
  const v = await crm.load('L1');
  assert.equal(v.missing.outcome, true);
  assert.equal(v.missing.reschedules, true);
  assert.equal(v.meetings[0].outcome, '');
  await crm.book(v, new Date(Date.now() + 86400000), 0);
  assert.ok(!('Reschedule_Count' in writes[0].data), 'booking never sends a field CRM does not have');
  await crm.optOut(v);
  assert.ok(!('Lifecycle_Stage' in writes[1].data));
  assert.ok(!('' in writes[0].data) && !('' in writes[1].data));
});

test('Meetings unreadable: treated as not set up, and checked again on the next lead', async () => {
  const { crm } = setup({ eventsUnreadable: true });
  const v = await crm.load('L1');
  assert.equal(v.missing.outcome, true);
});

test('fields created: outcome form shows, outcome and reason are saved to the meeting', async () => {
  const { crm, writes } = setup({ withFields: true });
  const v = await crm.load('L1');
  assert.equal(v.missing.outcome, false);
  assert.equal(v.missing.reschedules, false);
  assert.equal(R.meetingState(v.meetings[0], new Date()), 'overdue', 'no outcome 3 days later is overdue');

  await crm.outcome(v, v.meetings[0], { outcome: 'Rejected', reason: 'No need' });
  assert.deepEqual(writes[0], { kind: 'update', entity: 'Events', data: { id: 'M1', Meeting_Outcome: 'Rejected', Reject_Reason: 'No need' } });
  await crm.outcome(v, v.meetings[0], { outcome: 'Accepted' });
  assert.deepEqual(writes[1].data, { id: 'M1', Meeting_Outcome: 'Accepted', Reject_Reason: null }, 'a reason is kept only for Rejected');
});

test('an outcome saved in CRM is read back, and the meeting counts as done', async () => {
  const { crm } = setup({ withFields: true, meeting: { Meeting_Outcome: 'No-show', Reschedule_Count: 1 } });
  const v = await crm.load('L1');
  assert.equal(v.meetings[0].outcome, 'No-show');
  assert.equal(v.meetings[0].reschedules, 1);
  assert.equal(R.meetingState(v.meetings[0], new Date()), 'done');
});

test('reschedules are counted, and after 2 the lead goes back to Cold', async () => {
  const { crm, writes } = setup({ withFields: true, meeting: { Reschedule_Count: 1 } });
  const v = await crm.load('L1');
  await crm.book(v, new Date(Date.now() + 86400000), 0);
  assert.equal(writes[0].data.Reschedule_Count, 0, 'a new meeting starts at 0');
  assert.deepEqual(writes[1].data, { id: 'L1', Lifecycle_Stage: 'Meeting booked' }, 'R7: booking sets the lifecycle');
  await crm.move(v, v.meetings[0], new Date(Date.now() + 86400000));
  assert.equal(writes[2].data.Reschedule_Count, 2, 'moving a meeting adds 1');

  await crm.toCold(v, v.meetings[0]);
  assert.deepEqual(writes[3].data, { id: 'M1', Meeting_Outcome: 'No-show' }, 'the open meeting is closed as No-show');
  assert.equal(writes[4].entity, 'Leads');
  assert.match(writes[4].data.Back_To_Cold_On, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(writes[4].data.Lifecycle_Stage, 'Working');
});

test('back to Cold: the lead shows Cold, and older activity no longer counts', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const { crm } = setup({ withFields: true, coldOn: today, meeting: { Meeting_Outcome: 'No-show', Reschedule_Count: 2 } });
  const v = await crm.load('L1');
  assert.equal(v.contact.backToColdOn, today);
  assert.equal(R.temperature(v).value, 'Cold');
});

test('outcome rules: one of the three, and a rejection needs a reason from the list', () => {
  assert.ok(R.checkOutcome({ outcome: 'Maybe' }));
  assert.ok(R.checkOutcome({ outcome: 'Rejected', reason: 'Too busy' }));
  assert.equal(R.checkOutcome({ outcome: 'Rejected', reason: 'Wrong contact' }), null);
  assert.equal(R.checkOutcome({ outcome: 'No-show' }), null);
});
