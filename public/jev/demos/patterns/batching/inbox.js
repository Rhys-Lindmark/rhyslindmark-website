// Pattern 4 (batch your questions): the inbox and the triage code.
// `triage(ask)` is the decision code. It is the same in both halves of the demo;
// only `ask` changes. One-at-a-time passes an `ask` that makes a Jev call per
// question; batched passes one that reads from answers already in hand.
// Plain module, no DOM, so a node probe can import it too.

export const GATE = 0.5;

export const INBOX = [
  { from: 'Priya Raman <priya@halcyonhealth.org>', subject: 'Dashboards won’t load',
    body: 'Since about 9am none of our dashboards load, just a spinner. Our board meets at 2pm and the numbers they need are in there. Can someone look right now?' },
  { from: 'Marco Bellini <marco@tidewater.io>', subject: 'Charged twice',
    body: 'We were charged $480 twice on Dec 1. Please refund the duplicate. That’s the third billing mistake this year; if it happens again we’re moving to Looker.' },
  { from: 'Aisha Okafor <aisha@brightline.co>', subject: 'Pricing for a 40-person team',
    body: 'We’re choosing a dashboard tool for a 40-person analytics team. Do you offer annual pricing? Could we get a demo sometime next week?' },
  { from: 'Fieldnote Billing <billing@fieldnote-secure-pay.co>', subject: 'Action required: account suspension',
    body: 'Your Fieldnote account will be suspended in 24 hours due to a failed payment. Verify your card now at fieldnote-secure-pay.co/verify to avoid losing your data.' },
  { from: 'Dana Whitfield <ap@carrollgroup.com>', subject: 'W-9 for invoice 3318',
    body: 'Hi, our AP team needs Fieldnote’s W-9 on file before we can pay invoice 3318. Could you send it over? Thanks, Dana' },
  { from: 'Tom Hale <tom@orchardlabs.com>', subject: 'Love the CSV export',
    body: 'The new CSV export is great, thank you! Any chance of scheduled exports straight to S3? It would save us an hour every Monday.' },
  { from: 'Kenji Mori <kenji@paperplane.jp>', subject: 'Week starts on Sunday?',
    body: 'We set the week to start on Monday in settings, but the date picker still shows Sunday first, so our weekly charts are off by a day.' },
  { from: 'Lena Fischer <lena@northpeak.de>', subject: 'Adding 15 seats',
    body: 'We’d like to add 15 seats to our team plan before January. Is there a discount at that size?' },
];

export const DOCS = { w9: 'W-9', receipt: 'receipt', invoice_copy: 'invoice copy', security_report: 'security report' };

// The decision tree. `ask(id)` resolves to a Noul (a number) or a Choice
// ({ choice, probabilities }). Returns where the email goes and what else to do.
export async function triage(ask) {
  const yes = async id => (await ask(id)) > GATE;
  if (await yes('is_spam')) return { route: 'Quarantine' };
  if (await yes('is_outage')) return { route: 'Page on-call' };
  if (await yes('is_billing')) {
    const also = [];
    if (await yes('wants_refund')) also.push('refund');
    if (await yes('wants_document')) also.push(`send ${DOCS[(await ask('which_document')).choice]}`);
    if (await yes('threatens_to_cancel')) also.push('churn risk');
    return { route: 'Billing', also };
  }
  if (await yes('is_sales_lead')) return { route: (await yes('wants_demo')) ? 'Book a demo' : 'Sales' };
  if (await yes('is_bug')) return { route: 'Engineering' };
  if (await yes('is_feature_request')) return { route: 'Product board' };
  return { route: 'Support queue' };
}

// Tags nobody's tree reads. In the batched call they come back anyway.
export const EXTRAS = { is_frustrated: 'frustrated', has_deadline: 'deadline', mentions_competitor: 'names a competitor', is_praise: 'praise' };
