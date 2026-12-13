// Applicant letter templates for the Children's Theatre Investment Fund.
// Plain text with merge fields in double braces. Letters never carry assessor
// names, individual scores, Council discussion or Board discussion. Every
// outcome letter says the Board of the Initiative decided (plan section 12).
import type { FundStage, LetterCode, LetterTemplate } from './types'

const SIGN = `Kind regards,

{{staff_name}}
Children's Theatre Investment Fund
National Children's Theatre Initiative`

export const letterTemplates: LetterTemplate[] = [
  { code: 'R1', version: 1, name: 'Receipt', approvedBy: 'p_ceo', subject: 'We have received your expression of interest ({{reference}})',
    body: `Dear {{contact_first_name}},

Thank you for your expression of interest in the Children's Theatre Investment Fund for "{{project_title}}". Your reference is {{reference}}.

We will reply by {{reply_by}}. If anything changes before then, reply to this email and quote your reference.

${SIGN}` },
  { code: 'L1', version: 1, name: 'Fit reply and invitation', approvedBy: 'p_ceo', subject: 'Your expression of interest: next step ({{reference}})',
    body: `Dear {{contact_first_name}},

Thank you for telling us about "{{project_title}}". Your expression of interest meets the published eligibility tests for the {{stage}} stage, and we would like to invite you to {{conversation}}.

We will be in touch to arrange a time. The Children's Theatre Advisory Council will then send a recommendation to the Board of the National Children's Theatre Initiative, which makes every funding decision.

${SIGN}` },
  { code: 'L2', version: 1, name: 'Not progressed (published tests)', approvedBy: 'p_ceo', subject: 'Your expression of interest ({{reference}})',
    body: `Dear {{contact_first_name}},

Thank you for your expression of interest for "{{project_title}}". We cannot progress it because it does not meet these published eligibility tests:

{{failed_tests}}

This is a check against the published tests only, not a judgement of the project. You are welcome to express interest again once these tests are met. Our Fund guidelines explain each test.

${SIGN}` },
  { code: 'L3', version: 1, name: 'Submissions combined', approvedBy: 'p_ceo', subject: 'We have combined your submissions ({{reference}})',
    body: `Dear {{contact_first_name}},

We received more than one submission for "{{project_title}}". We have combined them under one reference, {{reference}}, and will use the latest details you gave us.

${SIGN}` },
  { code: 'L4', version: 1, name: 'More information needed', approvedBy: 'p_ceo', subject: 'More information needed ({{reference}})',
    body: `Dear {{contact_first_name}},

To keep considering "{{project_title}}" we need some more information:

{{information_needed}}

Please reply to this email. Our reply date is paused until we hear from you.

${SIGN}` },
  { code: 'L5', version: 1, name: 'Conversation booking', approvedBy: 'p_ceo', subject: 'Your conversation with the Fund ({{reference}})',
    body: `Dear {{contact_first_name}},

Your {{conversation}} for "{{project_title}}" is booked for {{conversation_time}}.

Let us know if you need any access support or adjustments for the conversation.

${SIGN}` },
  { code: 'L6', version: 1, name: 'Pitch session invitation', approvedBy: 'p_ceo', subject: 'Your pitch to the Council ({{reference}})',
    body: `Dear {{contact_first_name}},

You are invited to pitch "{{project_title}}" to a panel of the Children's Theatre Advisory Council.

Session: {{session_title}}
Your time: {{slot_time}} ({{slot_minutes}} minutes, including questions)
Where: {{session_where}}

Please come ready to talk to these prompts:
{{pitch_prompts}}

Please reply to confirm this time, or let us know if you need a different time or any access support or adjustments. A calendar invitation is attached.

${SIGN}` },
  { code: 'O1', version: 1, name: 'Approved', approvedBy: 'p_ceo', subject: 'Outcome of your request ({{reference}})',
    body: `Dear {{contact_first_name}},

The Board of the National Children's Theatre Initiative has approved a grant of {{amount}} from the Children's Theatre Investment Fund for "{{project_title}}".

The Board's reasons: {{reasons}}

We will send the funding agreement shortly.

${SIGN}` },
  { code: 'O2', version: 1, name: 'Approved with conditions', approvedBy: 'p_ceo', subject: 'Outcome of your request ({{reference}})',
    body: `Dear {{contact_first_name}},

The Board of the National Children's Theatre Initiative has approved a grant of {{amount}} from the Children's Theatre Investment Fund for "{{project_title}}", with these conditions:

{{conditions}}

The Board's reasons: {{reasons}}

We will send the funding agreement once the conditions are met.

${SIGN}` },
  { code: 'O3', version: 1, name: 'Approved at a lower amount', approvedBy: 'p_ceo', subject: 'Outcome of your request ({{reference}})',
    body: `Dear {{contact_first_name}},

The Board of the National Children's Theatre Initiative has approved a grant of {{amount}} from the Children's Theatre Investment Fund for "{{project_title}}". This is less than the {{amount_requested}} you asked for.

The Board's reasons: {{reasons}}

We will contact you to talk about the scope of the project at this amount.

${SIGN}` },
  { code: 'O4', version: 1, name: 'Declined with reasons', approvedBy: 'p_ceo', subject: 'Outcome of your request ({{reference}})',
    body: `Dear {{contact_first_name}},

The Board of the National Children's Theatre Initiative has decided not to fund "{{project_title}}" from the Children's Theatre Investment Fund.

The Board's reasons, against criteria version {{criteria_version}}: {{reasons}}

We would be glad to give you feedback. Reply to this email to arrange a call. You are welcome to express interest again.

${SIGN}` },
  { code: 'O5', version: 1, name: 'Deferred', approvedBy: 'p_ceo', subject: 'Outcome of your request ({{reference}})',
    body: `Dear {{contact_first_name}},

The Board of the National Children's Theatre Initiative has deferred its decision on "{{project_title}}".

The Board's reasons: {{reasons}}

We will tell you when it will be considered again.

${SIGN}` },
  { code: 'W1', version: 1, name: 'Withdrawal confirmed', approvedBy: 'p_ceo', subject: 'Withdrawal confirmed ({{reference}})',
    body: `Dear {{contact_first_name}},

We confirm that you have withdrawn your expression of interest for "{{project_title}}". You are welcome to express interest again at any time.

${SIGN}` },
]

export const templateFor = (code: LetterCode) => letterTemplates.find(t => t.code === code)!

/** Replace {{field}} with values. Unknown fields are left visible so staff can see what is missing. */
export const fillTemplate = (text: string, fields: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => (fields[k] !== undefined && fields[k] !== '' ? fields[k] : m))

export const conversationName = (stage: FundStage) => (stage === 'seed' ? 'a short Seed chat with Fund staff' : 'pitch to a panel of the Children\'s Theatre Advisory Council')

/** Outcome letters can only be drafted from a Board decision. */
export const OUTCOME_CODES: LetterCode[] = ['O1', 'O2', 'O3', 'O4', 'O5']
