// Approved Handyman SMS consent copy from the owner nurture plan (section 4).
// The rendered checkbox and the note stored on a Yes submission both use this text.

export const HANDYMAN_SMS_CONSENT_VERSION = "handyman-sms-v1-2026-09-26";

export const HANDYMAN_SMS_CONSENT_LEAD = "Yes, text me.";

export const HANDYMAN_SMS_CONSENT_BODY =
  " I agree that Good Life Home Co. may send me automated marketing and follow-up text messages about my Unfinished List and in-home quote at the mobile number I entered. Consent is not a condition of purchase. Up to 6 messages over about 8 weeks. Msg & data rates may apply. Reply STOP to opt out, HELP for help. ";

export const HANDYMAN_SMS_TERMS_LABEL = "[SMS Terms]";
export const HANDYMAN_SMS_PRIVACY_LABEL = "[Privacy Policy]";
export const HANDYMAN_SMS_LINK_SEPARATOR = " \u00b7 ";

export const HANDYMAN_SMS_TERMS_URL = "https://goodlifehomeco.pro/terms#sms";
export const HANDYMAN_SMS_PRIVACY_URL = "https://goodlifehomeco.pro/privacy";

export const HANDYMAN_SMS_CONSENT_TEXT =
  HANDYMAN_SMS_CONSENT_LEAD +
  HANDYMAN_SMS_CONSENT_BODY +
  HANDYMAN_SMS_TERMS_LABEL +
  HANDYMAN_SMS_LINK_SEPARATOR +
  HANDYMAN_SMS_PRIVACY_LABEL;

export const HANDYMAN_SMS_SMALL_PRINT =
  "By submitting, you're asking Good Life Home Co. to contact you about this request. We'll call you at the number above to schedule. We don't sell or share your mobile number or text consent with third parties for their marketing.";

// Page identity kept in Housecall Pro notes. Form submissions send
// lead_source "Website" (WEBSITE_LEAD_SOURCE in hcp-lead.js). Call tracking
// for (970) 634-6512 stays LP-Handyman outside this form payload.
export const HANDYMAN_LEAD_SOURCE = "LP-Handyman";
export const HANDYMAN_NURTURE_TAG = "nurture-handyman";

// The SMS checkbox is optional. The approved copy says consent is not a
// condition of purchase. Keep this false unless that checkbox is required.
export const HANDYMAN_SMS_CONSENT_REQUIRED = false;
