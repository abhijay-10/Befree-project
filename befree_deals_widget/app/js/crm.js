// Reads and writes Zoho CRM.
(function (root) {
  const C = root.BefreeConfig, R = root.BefreeRules, D = C.deal, X = C.extra;
  const id = v => (v && typeof v === 'object' ? v.id : v) || null;
  const name = v => (v && typeof v === 'object' ? v.name || v.full_name : v) || '';
  const many = v => (Array.isArray(v) ? v : [v]).map(name).filter(x => x && x !== '-None-');
  const why = e => (e && (e.message || (e.data && e.data[0] && e.data[0].message) || e.code)) || 'Unknown error';
  const failed = r => r && r.status !== 204 && r.statusText !== 'nocontent' && (r.code || r.status === 'error');

  async function one(entity, recordId) {
    const r = await ZOHO.CRM.API.getRecord({ Entity: entity, RecordID: recordId });
    if (!r || !r.data || !r.data[0]) throw new Error(entity + ' record could not be read. ' + why(r));
    return r.data[0];
  }
  async function related(dealId, list) {
    const r = await ZOHO.CRM.API.getRelatedRecords({ Entity: 'Deals', RecordID: dealId, RelatedList: list, page: 1, per_page: 200 });
    if (r && r.data) return r.data;
    if (failed(r)) throw new Error(why(r));
    return [];
  }
  // Deals have no Country field: it comes from the account, then the contact, then the description (as in the Admin widget)
  const COUNTRIES = { US: ['us', 'usa', 'unitedstates', 'unitedstatesofamerica', 'america'], UK: ['uk', 'gb', 'unitedkingdom', 'greatbritain', 'england', 'scotland', 'wales', 'northernireland'], AU: ['au', 'aus', 'australia'] };
  const countryCode = v => { const k = String(v || '').toLowerCase().replace(/[^a-z]/g, ''); return Object.keys(COUNTRIES).find(c => COUNTRIES[c].includes(k)) || ''; };
  async function countriesOf(entity, fields) {
    const out = new Map();
    try {
      for (let page = 1; page <= 10; page++) {
        const r = await ZOHO.CRM.API.getAllRecords({ Entity: entity, per_page: 200, page });
        ((r && r.data) || []).forEach(x => { const code = fields.map(f => countryCode(x[f])).find(Boolean); if (code) out.set(x.id, code); });
        if (!r || !r.info || !r.info.more_records) break;
      }
    } catch (e) { /* the other sources are still used */ }
    return out;
  }
  const written = text => (/country\s*:\s*([A-Za-z. ]+?)\s*(?=[\r\n,;|]|services|phone|email|message|$)/i.exec(text || '') || [])[1];
  // Website form records count as Website: a web form Lead Source, or the enquiry text in Description
  const webSource = (source, description) => /^web\s*-?\s*(site\s*)?forms?$/i.test(String(source || '').trim()) || (/services?\s+requested\s*(?:\(\d+\))?\s*:/i.test(description || '') && !/^(email|webinars?|events?|linkedin|google|social)/i.test(source || '')) ? 'Website' : source || '';
  // Tasks of a deal through a CRM query, used when the Tasks related list cannot be read
  async function tasksOf(dealId) {
    if (!/^\d+$/.test(String(dealId))) return [];
    const r = await ZOHO.CRM.API.coql({ select_query: `select Subject, Due_Date, Status from Tasks where What_Id = '${dealId}' limit 0, 200` });
    if (r && r.data) return r.data;
    if (failed(r)) throw new Error(why(r));
    return [];
  }
  async function saved(call) {
    const r = await call;
    const x = r && r.data && r.data[0];
    if (!x || x.code !== 'SUCCESS') throw new Error(why(x || r));
  }
  const update = (v, data) => saved(ZOHO.CRM.API.updateRecord({ Entity: 'Deals', APIData: { id: v.deal.id, ...data }, Trigger: ['workflow', 'blueprint'] }));
  // A stage change also sets the probability of that stage, so the two never disagree
  // "stage" is the name shown in CRM. It is saved as its API value.
  const toStage = (v, stage) => {
    const p = R.stageProb(stage, v.stageProbs);
    return { [D.stage]: (v.stageValue || {})[stage] || stage, ...(p === null || (v.notFound || []).includes(D.probability) ? {} : { [D.probability]: p }) };
  };

  const isId = v => /^\d{8,}$/.test(v || '');
  const idNames = f => Object.fromEntries(((f && f.pick_list_values) || []).filter(p => p.id).map(p => [String(p.id), p.display_value || p.actual_value]));

  // The Stage field as the CRM pipeline shows it. A stage is named by its label (display value), and its API value
  // is kept only for saving: a renamed stage keeps its old API value, for example "Verbal Commitment" = Negotiation/Review.
  function stageOptions(f) {
    const all = ((f && f.pick_list_values) || []).map(p => ({ value: p.actual_value || p.display_value, label: p.display_value || p.actual_value, prob: p.probability, used: p.type !== 'unused' }))
      .filter(p => p.value && p.value !== '-None-');
    const used = all.filter(p => p.used);
    // A Befree stage that the field lists only as unused is still offered, as a pipeline may use it
    const extra = all.filter(p => !p.used && R.befreeStage(p.label) && !used.some(u => R.befreeStage(u.label) === R.befreeStage(p.label)));
    return {
      stages: used.concat(extra).map(p => p.label),
      stageValue: Object.fromEntries(all.map(p => [p.label, p.value])),
      stageLabel: Object.fromEntries(all.map(p => [p.value, p.label]).concat(all.map(p => [p.label, p.label]))),
      // The probability set for each stage in the CRM Stage field (its pipeline and probability settings)
      stageProbs: Object.fromEntries(all.filter(p => p.prob !== undefined && p.prob !== null && p.prob !== '').map(p => [p.label, Number(p.prob)]))
    };
  }

  // Reads the real Deals fields from CRM, so stage names, reasons and services are never guessed
  let metaJob = null;
  const meta = () => metaJob || (metaJob = (async () => {
    const out = { read: false, stages: [], reasons: [], notFound: [], service: { field: D.service, label: 'Service', multi: false, editable: false, options: [] } };
    let fields = [];
    try {
      const r = await ZOHO.CRM.META.getFields({ Entity: 'Deals' });
      fields = (r && r.fields) || [];
    } catch (e) { out.why = why(e); }
    if (!fields.length) return { ...out, why: out.why || 'No fields were returned' };
    const by = n => fields.find(f => f.api_name === n);
    const values = f => ((f && f.pick_list_values) || []).filter(p => p.type !== 'unused').map(p => p.actual_value || p.display_value).filter(x => x && x !== '-None-');
    const s = by(D.service);
    return {
      read: true, stageIds: idNames(by(D.stage)), ...stageOptions(by(D.stage)), reasons: values(by(D.lostReason)),
      notFound: Object.values(D).concat(Object.values(C.serviceAmounts), Object.entries(X).filter(([k, n]) => n && !k.startsWith('touch')).map(e => e[1])).filter(n => !by(n)),
      service: s ? {
        field: s.api_name, label: s.field_label || 'Service', multi: s.data_type === 'multiselectpicklist',
        editable: s.data_type === 'picklist' || s.data_type === 'multiselectpicklist', options: values(s)
      } : { ...out.service, field: '' }
    };
  })());

  let userJob = null;
  const me = () => userJob || (userJob = ZOHO.CRM.CONFIG.getCurrentUser().then(r => {
    const u = (r && r.users && r.users[0]) || {}, profile = u.profile && u.profile.name;
    return { id: u.id, name: u.full_name || '', profile, role: C.profiles[profile] || 'View only', country: null };
  }));

  // CRM may give a contact role as an ID instead of its name, so the role list is read once
  let rolesJob = null;
  const roleList = () => rolesJob || (rolesJob = new Promise(done => {
    const timer = setTimeout(() => done({}), 4000);
    const finish = list => { clearTimeout(timer); done(Object.fromEntries((list || []).map(x => [x.id, x.name]))); };
    try {
      Promise.resolve(ZOHO.CRM.API.getRecord({ Entity: 'Contacts', RecordID: 'roles' })).then(r => finish(r && (r.contact_roles || (r.data && r.data.contact_roles) || [])), () => finish());
    } catch (e) { finish(); }
  }));
  async function readRoles(rows) {
    if (!rows) return null;
    const raw = x => name(x.Contact_Role) || id(x.Contact_Role) || name(x.Role);
    const known = C.contactRoles || {};
    const list = rows.some(x => isId(raw(x)) && !known[raw(x)]) ? await roleList() : {};
    return rows.map(x => {
      const v = raw(x), role = isId(v) ? known[v] || list[v] || '' : v;
      return { name: x.Full_Name || [x.First_Name, x.Last_Name].filter(Boolean).join(' ') || name(x.Contact_Name), role: role || '', unread: isId(v) && !role ? v : '' };
    });
  }

  // The stage history may give a stage as an ID. Its name is looked up in the fields, then the layouts, then config.js.
  let layoutJob = null;
  const layoutStages = () => layoutJob || (layoutJob = new Promise(done => {
    const timer = setTimeout(() => done({}), 4000);
    const finish = out => { clearTimeout(timer); done(out || {}); };
    try {
      Promise.resolve(ZOHO.CRM.META.getLayouts({ Entity: 'Deals' })).then(r => finish(Object.assign({}, ...((r && r.layouts) || []).flatMap(l => l.sections || []).flatMap(x => x.fields || []).filter(f => f.api_name === D.stage).map(idNames))), () => finish());
    } catch (e) { finish(); }
  }));
  async function readHistory(rows, fromFields, labels) {
    if (!rows) return null;
    const known = { ...C.stageIds, ...fromFields }, raw = h => String(name(h.Stage) || id(h.Stage) || '');
    const more = rows.some(h => isId(raw(h)) && !known[raw(h)]) ? await layoutStages() : {};
    const stage = v => isId(v) ? known[v] || more[v] || 'Stage ID ' + v : v;
    const shown = v => (labels || {})[v] || v; // the name the CRM shows now
    return rows.map(h => ({ stage: shown(stage(raw(h))), prob: h.Probability, closeDate: h.Close_Date || h.Closing_Date || null, at: h.Modified_Time || h.Last_Modified_Time || h.Created_Time, by: name(h.Modified_By) })).filter(h => h.at);
  }

  async function touches(accountId) {
    const q = `select ${X.touchType}, ${X.touchChannel}, ${X.touchDate} from ${X.touchModule} where ${X.touchAccount} = '${accountId}' order by ${X.touchDate} desc limit 0, 200`;
    const r = await ZOHO.CRM.API.coql({ select_query: q });
    if (r && r.data) return r.data.map(t => ({ type: t[X.touchType], channel: t[X.touchChannel], date: t[X.touchDate], who: '' }));
    if (failed(r)) throw new Error(why(r));
    return [];
  }
  const hasTouches = !!(X.touchModule && X.touchAccount && X.touchType && X.touchChannel && X.touchDate);

  root.BefreeCrm = {
    live: true,
    async load(dealId) {
      const problems = {};
      const safe = (key, p) => p.catch(e => { problems[key] = why(e); return null; });
      const [m, user, r] = await Promise.all([meta(), me(), one('Deals', dealId)]);
      const accountId = id(r[D.account]), createdById = id(r[D.createdBy]), ownerId = id(r[D.owner]);
      if (!R.canSee(user, { createdById, ownerId })) throw new Error('A BDE can open only the deals they raised or own.');
      const [notes, tasks, files] = await Promise.all([safe('notes', related(dealId, 'Notes')), safe('tasks', related(dealId, 'Tasks').catch(() => tasksOf(dealId))), safe('files', related(dealId, 'Attachments'))]);
      const [account, roles, history, seen] = await Promise.all([
        accountId ? safe('account', one('Accounts', accountId)) : null,
        safe('roles', related(dealId, 'Contact_Roles')),
        safe('history', related(dealId, 'Stage_History')),
        hasTouches && accountId ? safe('touches', touches(accountId)) : null
      ]);
      // The deal's stage by the name the CRM shows, whether it came back as the API value or the label
      const stage = (m.stageLabel || {})[r[D.stage]] || r[D.stage] || '';
      const prob = r[D.probability] === null || r[D.probability] === undefined ? R.stageProb(stage, m.stageProbs) : Number(r[D.probability]);
      return {
        notes: (notes || []).map(n => ({ title: n.Note_Title || '', text: n.Note_Content || '' })),
        tasks: (tasks || []).map(t => ({ id: t.id, subject: t.Subject, due: t.Due_Date, open: t.Status !== 'Completed' })),
        files: (files || []).map(a => ({ name: a.File_Name, size: Number(a.Size) || 0 })),
        live: true, now: new Date(), user, problems, notFound: m.notFound, service: m.service, metaWhy: m.why,
        stages: m.stages.length ? m.stages : C.stages.map(s => s.name), stagesKnown: m.stages.length > 0, stageProbs: m.stageProbs || {}, stageValue: m.stageValue || {}, reasons: m.reasons,
        missing: { sourcedBy: !X.sourcedBy, approval: !X.approval, acceptance: !X.acceptance, touches: !hasTouches },
        deal: {
          id: r.id, name: r[D.name] || 'No name', accountId, accountName: name(r[D.account]), accountOwner: account ? name(account.Owner) : accountId ? null : '',
          contactId: id(r[D.contact]), contactName: name(r[D.contact]), owner: name(r[D.owner]), ownerId, createdBy: name(r[D.createdBy]), createdById,
          stage, prob, amount: r[D.amount], expected: r[D.expected], symbol: typeof r.$currency_symbol === 'string' ? r.$currency_symbol : '',
          created: r.Created_Time, modified: r.Modified_Time, closeDate: r[D.closeDate] || null, timeline: r[C.timeline] || null, nextStep: r[D.nextStep] || '',
          nextStepUpdated: X.nextStepUpdated ? r[X.nextStepUpdated] : null, services: many(r[D.service]), serviceAmounts: Object.fromEntries(Object.entries(C.serviceAmounts).map(([s, f]) => [s, r[f]])), lostReason: r[D.lostReason] || '',
          type: r[D.type], leadSource: webSource(r[D.leadSource], r[D.description]), campaign: name(r[D.campaign]), description: r[D.description],
          sourcedBy: X.sourcedBy ? r[X.sourcedBy] || '' : '', approval: X.approval ? r[X.approval] || '' : '', acceptance: X.acceptance ? r[X.acceptance] || '' : '', rejectReason: X.rejectReason ? r[X.rejectReason] || '' : '',
          roles: await readRoles(roles),
          history: await readHistory(history, m.stageIds, m.stageLabel),
          touches: seen
        }
      };
    },
    // For the web tab, where no record is open
    async deals() {
      const [m, user] = await Promise.all([meta(), me()]), all = [];
      for (let page = 1; page <= 10; page++) { // CRM allows 2,000 records this way
        const r = await ZOHO.CRM.API.getAllRecords({ Entity: 'Deals', sort_order: 'desc', per_page: 200, page });
        if (r && r.data) all.push(...r.data);
        else if (failed(r)) throw new Error('Deals could not be read. ' + why(r));
        if (!r || !r.info || !r.info.more_records) break;
        if (page === 10) all.partial = true;
      }
      const [accounts, contacts] = await Promise.all([countriesOf('Accounts', ['Billing_Country', 'Country']), countriesOf('Contacts', ['Mailing_Country', 'Country'])]);
      const countryOf = r => countryCode(r.Country) || accounts.get(id(r[D.account])) || contacts.get(id(r[D.contact])) || countryCode(written(r[D.description]));
      const list = all.filter(r => R.canSee(user, { createdById: id(r[D.createdBy]), ownerId: id(r[D.owner]) })).map(r => ({
        id: r.id, name: r[D.name] || 'No name', sub: [name(r[D.account]), (m.stageLabel || {})[r[D.stage]] || r[D.stage]].filter(Boolean).join(', '), services: m.service.field ? many(r[D.service]) : [],
        country: countryOf(r), source: webSource(r[D.leadSource], r[D.description]),
        amount: r[D.amount], symbol: typeof r.$currency_symbol === 'string' ? r.$currency_symbol : ''
      }));
      list.partial = !!all.partial;
      return list;
    },
    // The stage note is kept on the deal, and saved before the stage changes
    async move(v, to, note) {
      await saved(ZOHO.CRM.API.addNotes({ Entity: 'Deals', RecordID: v.deal.id, Title: 'Stage update: ' + to, Content: note }));
      await update(v, toStage(v, to));
    },
    addNote: (v, text) => saved(ZOHO.CRM.API.addNotes({ Entity: 'Deals', RecordID: v.deal.id, Title: 'Note', Content: text })),
    addTask: (v, subject, due) => saved(ZOHO.CRM.API.insertRecord({ Entity: 'Tasks', APIData: { Subject: subject, Due_Date: due, What_Id: v.deal.id, $se_module: 'Deals', Status: 'Not Started' }, Trigger: ['workflow'] })),
    closeTask: (v, taskId) => saved(ZOHO.CRM.API.updateRecord({ Entity: 'Tasks', APIData: { id: taskId, Status: 'Completed' }, Trigger: ['workflow'] })),
    attach: (v, file) => saved(ZOHO.CRM.API.attachFile({ Entity: 'Deals', RecordID: v.deal.id, File: { Name: file.name, Content: file } })),
    lose: (v, stage, reason) => update(v, { ...toStage(v, stage), [D.lostReason]: reason }),
    // "to" is the stage the next step moves the deal to, if any
    async nextStep(v, text, to) {
      if (to) await saved(ZOHO.CRM.API.addNotes({ Entity: 'Deals', RecordID: v.deal.id, Title: 'Stage update: ' + to, Content: 'Moved from the next step: ' + text }));
      await update(v, { [D.nextStep]: text || null, ...(to ? toStage(v, to) : {}), ...(X.nextStepUpdated ? { [X.nextStepUpdated]: new Date().toLocaleDateString('en-CA') } : {}) });
    },
    closeDate: (v, date) => update(v, { [D.closeDate]: date }),
    setService: (v, list) => update(v, { [D.service]: v.service.multi ? list : list[0] || null }),
    decide: (v, accepted, reason) => update(v, { [X.acceptance]: accepted ? 'Accepted' : 'Rejected', ...(X.rejectReason && !accepted ? { [X.rejectReason]: reason } : {}) }),
    open: (entity, recordId) => ZOHO.CRM.UI.Record.open({ Entity: entity, RecordID: recordId }),
    // Resolves with the id of the deal page the widget sits on, or null in a web tab
    start: () => new Promise((resolve, reject) => {
      if (typeof ZOHO === 'undefined') return reject(new Error('The Zoho SDK did not load.'));
      const timer = setTimeout(() => reject(new Error('Zoho CRM did not respond.')), 10000);
      ZOHO.embeddedApp.on('PageLoad', d => {
        clearTimeout(timer);
        const recordId = d && (Array.isArray(d.EntityId) ? d.EntityId[0] : d.EntityId);
        if (!recordId) return resolve(null);
        if (d.Entity && d.Entity !== 'Deals') return reject(new Error('Place this widget on a Deals page.'));
        resolve(recordId);
      });
      ZOHO.embeddedApp.init();
    })
  };
})(this);
