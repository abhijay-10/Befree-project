// Settings shared by the Befree widgets. Change names and lists here, not in the other files.
(function (root) {
  const C = {
    // CRM module API names
    modules: { contact: 'Contacts', account: 'Accounts', deal: 'Deals', touch: 'Touches', task: 'Tasks', meeting: 'Events' },

    // LEADS MODULE: field API names taken from your CRM.
    // '' means the field does not exist yet. The widget then shows "Not set up yet" for that part.
    lead: {
      firstName: 'First_Name', lastName: 'Last_Name', title: 'Designation', email: 'Email', company: 'Company',
      country: 'Country', staff: 'No_of_Employees', owner: 'Owner', status: 'Lead_Status',
      optedOut: 'Email_Opt_Out', convertedDeal: 'Converted_Deal',
      phone: 'Phone', mobile: 'Mobile', source: 'Lead_Source', industry: 'Industry', rating: 'Rating', website: 'Website', city: 'City',
      // API name of the service field. If '', the widget looks for a field labelled Service, Services or Service Line
      service: 'Services_List',
      // Step 6 (R4): used only when CRM has the field (crm.js checks); until then "Not set up yet" is shown
      lifecycle: 'Lifecycle_Stage', backToColdOn: 'Back_To_Cold_On',
      // Touches: fill both once the module exists and has a lookup to Leads
      touchModule: '', touchLookup: '',
      // Custom fields on Meetings (Events) and Tasks
      // outcome, reason, reschedules (step 6, R4): Meetings fields, used only when CRM has them (crm.js checks)
      selfBooked: '', outcome: 'Meeting_Outcome', reason: 'Reject_Reason', reschedules: 'Reschedule_Count', taskType: ''
    },
    // AI summary: API name of the CRM function that calls OpenAI (see crm_functions/lead_ai_summary.dg)
    // savedField: Leads field that keeps the last summary (Multi Line, Large). Without it, summaries are kept in the browser only.
    // temperatureField: Leads pick list filled by the function: Hot, Warm, Cold, Not enough data. The Admin widget counts it.
    ai: { functionName: 'lead_ai_summary', savedField: 'AI_Summary_Data', temperatureField: 'Lead_Temperature' },
    // true: a sent meeting invitation counts as Meeting accepted and unlocks Convert to Deal.
    // false: only the meeting outcome Accepted does (Befree rule R4).
    acceptOnInvite: true,
    inviteNote: 'Meeting invitation sent', // title of the note kept on the lead
    // CRM sender of the invitation ('' = the signed-in user's CRM email address)
    inviteFrom: '',
    // Backup mail server (server/index.js, POST /api/send-invitation), used when CRM refuses or fails to send,
    // e.g. 'https://mail.yourdomain.com/api/send-invitation'. '' = the local zet server the widget was loaded from
    // (https://127.0.0.1:5000) while testing; inside CRM with '' there is no backup.
    mailFallbackUrl: '',
    // functionName: CRM function that converts the lead (see crm_functions/lead_convert_to_deal.dg)
    convert: { functionName: 'lead_convert_to_deal' },
    // Duplicate alert: these email domains do not identify a company
    freeMail: ['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.co.uk', 'yahoo.com.au', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'rediffmail.com', 'bigpond.com', 'zoho.com', 'zohomail.com'],
    closedTaskStatus: ['Completed', 'Done', 'Cancelled'],

    // CONTACTS MODULE: suggested API names, not confirmed. Confirm these in Setup > Developer Hub > APIs & SDKs > API Names.
    fields: {
      contact: {
        name: 'Full_Name', title: 'Title', email: 'Email', account: 'Account_Name',
        lifecycle: 'Lifecycle_Stage', optedOut: 'Email_Opt_Out', backToColdOn: 'Back_To_Cold_On'
      },
      account: { name: 'Account_Name', country: 'Country', staff: 'Employees', owner: 'Owner' },
      touch: { contact: 'Contact', account: 'Account', type: 'Touch_Type', channel: 'Channel', date: 'Touch_Date' },
      task: { contact: 'Who_Id', subject: 'Subject', type: 'Task_Type', owner: 'Owner', due: 'Due_Date', status: 'Status' },
      meeting: {
        contact: 'Who_Id', title: 'Event_Title', start: 'Start_DateTime', end: 'End_DateTime',
        selfBooked: 'Self_Booked', outcome: 'Meeting_Outcome', reason: 'Reject_Reason', reschedules: 'Reschedule_Count'
      },
      deal: { name: 'Deal_Name', account: 'Account_Name', stage: 'Stage', createdBy: 'Created_By' }
    },

    // CRM profile name -> Befree role. Any other profile is view only.
    profiles: { Administrator: 'Admin', Admin: 'Admin', RevOps: 'Admin', BDM: 'BDM', BDE: 'BDE', Marketing: 'Marketing' },

    // R8a
    // Fill in your real staff, for example { id: 'zoho user id', name: 'Full name', role: 'BDM', country: 'UK' }.
    // Roles: Admin, BDM, BDE, Marketing. Used to suggest who should follow up a lead.
    users: [
      // R8a sample owners. Routing shows the name and role only, so no Zoho user ID is needed.
      // Country: AU, UK or US (the same codes as the lead's country). Admin and Marketing have no country.
      { name: 'RevOps', role: 'Admin', country: null },
      { name: 'Sam', role: 'BDM', country: 'UK' },
      { name: 'Tina', role: 'BDE', country: 'UK' },
      { name: 'Brad', role: 'BDM', country: 'US' },
      { name: 'Cooper', role: 'BDE', country: 'US' },
      { name: 'Ross', role: 'BDM', country: 'AU' },
      { name: 'Rick', role: 'BDE', country: 'AU' },
      { name: 'Marketing', role: 'Marketing', country: null }
    ],

    // R2
    stages: { 'Qualified': 10, 'Needs confirmed': 25, 'Proposal presented': 50, 'Agreement sent': 75, 'Verbal commitment': 90, 'Closed-won': 100, 'Closed-lost': 0 },

    // R5
    highIntentTypes: ['Pricing page', 'Offer request', 'Meeting request', 'Self-booked meeting'],
    warmDays: 30,
    hotDays: 30, // ASSUMPTION: the brief gives no time limit for Hot

    // R4
    outcomes: ['Accepted', 'Rejected', 'No-show'],
    maxReschedules: 2,
    rejectReasons: ['Not a fit', 'No need', 'Wrong contact', 'Other'], // R9 PLACEHOLDER

    // Lead sources, in this order, for the "All lead sources" filter (the same channels as the Admin widget).
    // Old leads saved as "Website" are shown as "Web Form".
    LEAD_SOURCES: ['Email', 'Webinars', 'Events', 'LinkedIn Organic', 'LinkedIn Ads', 'Google Ads', 'Web Form', 'Social Media']
  };
  if (typeof module !== 'undefined') module.exports = C; else root.BefreeConfig = C;
})(this);
