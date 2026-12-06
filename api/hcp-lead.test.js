import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HANDYMAN_LEAD_SOURCE,
  HANDYMAN_NURTURE_TAG,
  HANDYMAN_SMS_CONSENT_BODY,
  HANDYMAN_SMS_CONSENT_LEAD,
  HANDYMAN_SMS_CONSENT_TEXT,
  HANDYMAN_SMS_CONSENT_VERSION,
  HANDYMAN_SMS_LINK_SEPARATOR,
  HANDYMAN_SMS_PRIVACY_LABEL,
  HANDYMAN_SMS_SMALL_PRINT,
  HANDYMAN_SMS_TERMS_LABEL
} from "./handyman-consent.js";
import { ATTRIBUTION_FIELDS } from "./attribution.js";
import handler, { applyLeadSourceAndTags, buildHcpLead, WEBSITE_LEAD_SOURCE } from "./hcp-lead.js";
import { prepareHandymanHcpPayload } from "./hcp-lookups.js";

// buildHcpLead tests do not call Housecall Pro. Handler tests below mock
// fetch. They must not request /api/hcp-lead or the live Housecall Pro API —
// each of those creates a real lead.

const APPROVED_CONSENT_TEXT =
  "Yes, text me. I agree that Good Life Home Co. may send me automated marketing and follow-up text messages about my Unfinished List and in-home quote at the mobile number I entered. Consent is not a condition of purchase. Up to 6 messages over about 8 weeks. Msg & data rates may apply. Reply STOP to opt out, HELP for help. [SMS Terms] \u00b7 [Privacy Policy]";

const APPROVED_SMALL_PRINT =
  "By submitting, you're asking Good Life Home Co. to contact you about this request. We'll call you at the number above to schedule. We don't sell or share your mobile number or text consent with third parties for their marketing.";

const NOW = "2026-09-26T16:00:00.000Z";
const PAGE = "https://handyman.goodlifehomeco.pro/";
const REFERER = "https://handyman.goodlifehomeco.pro/referer-fallback";

function base(overrides = {}) {
  return {
    name: "Jordan Lee",
    phone: "9705550100",
    zip: "80525",
    projectList: "Sticky door",
    ...overrides
  };
}

function build(overrides = {}, options = {}) {
  return buildHcpLead(base(overrides), { now: NOW, ...options });
}

test("approved handyman consent text and small print are verbatim", () => {
  assert.equal(HANDYMAN_SMS_CONSENT_TEXT, APPROVED_CONSENT_TEXT);
  assert.equal(
    HANDYMAN_SMS_CONSENT_LEAD +
      HANDYMAN_SMS_CONSENT_BODY +
      HANDYMAN_SMS_TERMS_LABEL +
      HANDYMAN_SMS_LINK_SEPARATOR +
      HANDYMAN_SMS_PRIVACY_LABEL,
    APPROVED_CONSENT_TEXT
  );
  assert.equal(HANDYMAN_SMS_LINK_SEPARATOR, " \u00b7 ");
  assert.equal(HANDYMAN_SMS_CONSENT_VERSION, "handyman-sms-v1-2026-09-26");
  assert.equal(HANDYMAN_SMS_SMALL_PRINT, APPROVED_SMALL_PRINT);
  assert.equal(HANDYMAN_LEAD_SOURCE, "LP-Handyman");
  assert.equal(HANDYMAN_NURTURE_TAG, "nurture-handyman");
});

test("applyLeadSourceAndTags sets lead_source and tags on the lead and the customer", () => {
  const mapped = applyLeadSourceAndTags(
    { customer: { first_name: "Jordan" } },
    { leadSource: "Website", tags: ["nurture-handyman"] }
  );

  assert.equal(WEBSITE_LEAD_SOURCE, "Website");
  assert.deepEqual(mapped, {
    lead_source: "Website",
    tags: ["nurture-handyman"],
    customer: {
      first_name: "Jordan",
      lead_source: "Website",
      tags: ["nurture-handyman"]
    }
  });
  assert.notEqual(mapped.tags, mapped.customer.tags);
});

test("consent yes with email sets nurture tag, lead source, and the consent record", () => {
  const result = build({
    email: " jordan@example.com ",
    smsConsent: true,
    pageUrl: PAGE
  }, { referer: REFERER });

  assert.equal(result.ok, true);
  const { body } = result;
  assert.equal(body.lead_source, "Website");
  assert.deepEqual(body.tags, ["nurture-handyman"]);
  assert.equal(body.customer.lead_source, "Website");
  assert.deepEqual(body.customer.tags, ["nurture-handyman"]);
  assert.equal(body.customer.email, "jordan@example.com");
  assert.equal(body.customer.first_name, "Jordan");
  assert.equal(body.customer.last_name, "Lee");

  const notes = body.customer.notes;
  const consentAt = notes.indexOf("SMS consent: Yes");
  assert.notEqual(consentAt, -1);
  const record = notes.slice(consentAt);
  assert.equal(
    record,
    [
      "SMS consent: Yes",
      NOW,
      PAGE,
      "handyman-sms-v1-2026-09-26",
      APPROVED_CONSENT_TEXT
    ].join("\n")
  );
  assert.equal(notes.includes(REFERER), false);
  assert.equal(notes.includes("SMS consent: No"), false);
});

test("consent no omits the nurture tag, email, and verbatim consent text", () => {
  const result = build({ smsConsent: false }, { referer: REFERER });

  assert.equal(result.ok, true);
  const { body } = result;
  assert.equal(body.lead_source, "Website");
  assert.deepEqual(body.tags, []);
  assert.equal(body.customer.lead_source, "Website");
  assert.deepEqual(body.customer.tags, []);
  assert.equal(Object.hasOwn(body.customer, "email"), false);

  const notes = body.customer.notes;
  const consentAt = notes.indexOf("SMS consent: No");
  assert.notEqual(consentAt, -1);
  assert.equal(
    notes.slice(consentAt),
    [
      "SMS consent: No",
      NOW,
      REFERER,
      "handyman-sms-v1-2026-09-26"
    ].join("\n")
  );
  assert.equal(notes.includes(APPROVED_CONSENT_TEXT), false);
  assert.equal(notes.includes("Yes, text me."), false);
  assert.equal(notes.includes("nurture-handyman"), false);
});

test("email absent when omitted or blank, and consent still records No", () => {
  for (const email of [undefined, "", "   "]) {
    const result = build({ email });
    assert.equal(result.ok, true, `expected ok for email ${JSON.stringify(email)}`);
    assert.equal(Object.hasOwn(result.body.customer, "email"), false);
    assert.deepEqual(result.body.tags, []);
    assert.match(result.body.customer.notes, /SMS consent: No/);
    assert.equal(result.body.customer.notes.includes(APPROVED_CONSENT_TEXT), false);
  }
});

test("invalid email is rejected for consent yes and no", () => {
  const invalid = ["not-an-email", "ada@", "@example.com", "ada@example", "ada @example.com", "ada@@example.com"];
  for (const email of invalid) {
    for (const smsConsent of [true, false]) {
      const result = build({ email, smsConsent });
      assert.equal(result.ok, false, `expected reject for ${email} consent=${smsConsent}`);
      assert.equal(result.body, undefined);
      assert.match(result.error, /valid email/i);
    }
  }
});

test("a valid email without consent is kept and does not add the nurture tag", () => {
  const result = build({ email: "jordan@example.com", smsConsent: false, pageUrl: PAGE });
  assert.equal(result.ok, true);
  assert.equal(result.body.customer.email, "jordan@example.com");
  assert.deepEqual(result.body.tags, []);
  assert.deepEqual(result.body.customer.tags, []);
  assert.match(result.body.customer.notes, /SMS consent: No/);
});

test("pageUrl is preferred over Referer", () => {
  const result = build({ smsConsent: true, pageUrl: PAGE }, { referer: REFERER });
  assert.match(result.body.customer.notes, new RegExp(PAGE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(result.body.customer.notes.includes(REFERER), false);
});

function attributionLines(notes) {
  const values = {};
  for (const key of ATTRIBUTION_FIELDS) {
    const match = notes.match(new RegExp(`^${key}: (.*)$`, "m"));
    assert.ok(match, `missing ${key} in notes`);
    values[key] = match[1];
  }
  return values;
}

test("attribution from the body is stored verbatim and beats pageUrl", () => {
  const pageUrl = `${PAGE}?utm_source=from-url&utm_medium=cpc&utm_campaign=url-campaign&fbclid=url-click`;
  const result = build({
    smsConsent: true,
    pageUrl,
    utm_source: "  Facebook  ",
    utm_medium: "",
    utm_campaign: "Spring 2026",
    utm_content: "ad-1",
    utm_term: "door repair",
    fbclid: ""
  });

  assert.equal(result.ok, true);
  assert.deepEqual(attributionLines(result.body.customer.notes), {
    utm_source: "  Facebook  ",
    utm_medium: "cpc",
    utm_campaign: "Spring 2026",
    utm_content: "ad-1",
    utm_term: "door repair",
    fbclid: "url-click"
  });
  assert.equal(result.body.customer.notes.includes("utm_source: fb"), false);
  assert.equal(result.body.customer.notes.includes("utm_source: facebook"), false);
  assert.equal(result.body.customer.notes.includes("utm_source: meta"), false);
});

test("pageUrl attribution is stored when the body omits the fields", () => {
  const pageUrl = `${PAGE}?utm_source=newsletter&utm_medium=email&utm_campaign=list&utm_content=hero&utm_term=patch&fbclid=IwAR0exact`;
  const result = build({ smsConsent: false, pageUrl });
  assert.deepEqual(attributionLines(result.body.customer.notes), {
    utm_source: "newsletter",
    utm_medium: "email",
    utm_campaign: "list",
    utm_content: "hero",
    utm_term: "patch",
    fbclid: "IwAR0exact"
  });
});

test("missing attribution stays empty instead of a default source", () => {
  const result = build({ smsConsent: false, pageUrl: PAGE });
  assert.deepEqual(attributionLines(result.body.customer.notes), {
    utm_source: "",
    utm_medium: "",
    utm_campaign: "",
    utm_content: "",
    utm_term: "",
    fbclid: ""
  });
});

test("non-boolean smsConsent does not opt in", () => {
  for (const smsConsent of [undefined, null, "true", "yes", 1, "false"]) {
    const result = build({ smsConsent, pageUrl: PAGE });
    assert.equal(result.ok, true);
    assert.deepEqual(result.body.tags, []);
    assert.match(result.body.customer.notes, /SMS consent: No/);
    assert.equal(result.body.customer.notes.includes(APPROVED_CONSENT_TEXT), false);
  }
});

test("notes keep the handyman page, LP-Handyman, UTMs, fbclid, and gclid", () => {
  const pageUrl = `${PAGE}?utm_source=google&utm_medium=cpc&gclid=click-from-url&fbclid=fb-from-url`;
  const result = build({
    smsConsent: false,
    pageUrl,
    gclid: "click-from-body"
  });
  assert.equal(result.ok, true);
  const notes = result.body.customer.notes;
  assert.match(notes, /Source: Good Life Handyman Landing Page/);
  assert.match(notes, /Landing page: handyman landing \(LP-Handyman\)/);
  assert.match(notes, /^utm_source: google$/m);
  assert.match(notes, /^utm_medium: cpc$/m);
  assert.match(notes, /^fbclid: fb-from-url$/m);
  assert.match(notes, /^gclid: click-from-body$/m);
  assert.equal(result.body.lead_source, "Website");
  assert.equal(result.body.customer.lead_source, "Website");
});

test("a gclid on the page URL is stored when the body omits it", () => {
  const result = build({
    smsConsent: false,
    pageUrl: `${PAGE}?gclid=CjwKurl`
  });
  assert.match(result.body.customer.notes, /^gclid: CjwKurl$/m);
});

test("missing gclid stays empty", () => {
  const result = build({ smsConsent: false, pageUrl: PAGE });
  assert.match(result.body.customer.notes, /^gclid: $/m);
});

const LEADS_URL = "https://api.housecallpro.com/leads";

function lookupCollection(url) {
  const href = String(url);
  if (href.startsWith("https://api.housecallpro.com/lead_sources")) return "lead_sources";
  if (href.startsWith("https://api.housecallpro.com/tags")) return "tags";
  return null;
}

function lookupResponse(collection, names, status = 200) {
  const ok = status >= 200 && status < 300;
  return {
    ok,
    status,
    json: async () => ({
      total_pages: 1,
      [collection]: names.map((name) => ({ name }))
    }),
    text: async () => ""
  };
}

function handlerRequest(overrides = {}) {
  return {
    method: "POST",
    body: {
      name: "Jordan Lee",
      phone: "9705550100",
      zip: "80525",
      projectList: "Sticky door",
      pageUrl: `${PAGE}?utm_source=google&gclid=click-1&fbclid=fb-1`,
      company_website: "",
      form_started_at: Date.now() - 10000,
      ...overrides
    },
    headers: {
      origin: "https://handyman.goodlifehomeco.pro",
      referer: "https://handyman.goodlifehomeco.pro/"
    }
  };
}

function handlerResponse() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
}

async function withHandlerEnv(run) {
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    HCP_API_KEY: process.env.HCP_API_KEY
  };
  const previousFetch = globalThis.fetch;
  process.env.NODE_ENV = "test";
  process.env.VERCEL_ENV = "production";
  process.env.HCP_API_KEY = "test-key-do-not-use";
  try {
    await run();
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("an unresolved Website source is omitted and the lead is still created", async () => {
  await withHandlerEnv(async () => {
    const leadPosts = [];
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      const collection = lookupCollection(href);
      if (collection) return lookupResponse(collection, [], 404);
      assert.equal(href, LEADS_URL);
      leadPosts.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "lead_no_source", customer: { id: "cus_no_source" } })
      };
    };

    const res = handlerResponse();
    await handler(handlerRequest(), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.leadId, "lead_no_source");
    assert.equal(leadPosts.length, 1);
    assert.equal(Object.hasOwn(leadPosts[0], "lead_source"), false);
    assert.equal(Object.hasOwn(leadPosts[0].customer, "lead_source"), false);
    assert.match(leadPosts[0].customer.notes, /handyman landing \(LP-Handyman\)/);
    assert.match(leadPosts[0].customer.notes, /Good Life Handyman Landing Page/);
    assert.match(leadPosts[0].customer.notes, /^utm_source: google$/m);
    assert.match(leadPosts[0].customer.notes, /^gclid: click-1$/m);
    assert.match(leadPosts[0].customer.notes, /^fbclid: fb-1$/m);
  });
});

test("a rejected Website source is dropped and the lead is created on retry", async () => {
  await withHandlerEnv(async () => {
    const leadPosts = [];
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      const collection = lookupCollection(href);
      if (collection) {
        assert.notEqual(init && init.method, "POST");
        const names = collection === "tags" ? ["nurture-handyman"] : ["Website"];
        return lookupResponse(collection, names);
      }
      assert.equal(href, LEADS_URL);
      const body = JSON.parse(init.body);
      leadPosts.push(body);
      if (leadPosts.length === 1) {
        return { ok: false, status: 422, text: async () => JSON.stringify({ error: "bad source" }) };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "lead_retry", customer: { id: "cus_retry" } })
      };
    };

    const res = handlerResponse();
    await handler(handlerRequest({ smsConsent: true }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.leadId, "lead_retry");
    assert.equal(leadPosts.length, 2);
    assert.equal(leadPosts[0].lead_source, "Website");
    assert.equal(leadPosts[0].customer.lead_source, "Website");
    assert.deepEqual(leadPosts[0].tags, ["nurture-handyman"]);
    assert.equal(Object.hasOwn(leadPosts[1], "lead_source"), false);
    assert.equal(Object.hasOwn(leadPosts[1].customer, "lead_source"), false);
    assert.deepEqual(leadPosts[1].tags, ["nurture-handyman"]);
    assert.match(leadPosts[1].customer.notes, /LP-Handyman/);
  });
});

test("a resolved Website source is sent once on the lead and the customer", async () => {
  await withHandlerEnv(async () => {
    const leadPosts = [];
    const methods = [];
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      methods.push(`${(init && init.method) || "GET"} ${href}`);
      const collection = lookupCollection(href);
      if (collection) {
        const names = collection === "tags" ? ["nurture-handyman"] : ["Website"];
        return lookupResponse(collection, names);
      }
      assert.equal(href, LEADS_URL);
      leadPosts.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "lead_website", customer: { id: "cus_website" } })
      };
    };

    const res = handlerResponse();
    await handler(handlerRequest(), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.leadId, "lead_website");
    assert.equal(leadPosts.length, 1);
    assert.equal(leadPosts[0].lead_source, "Website");
    assert.equal(leadPosts[0].customer.lead_source, "Website");
    assert.equal(methods.some((call) => call.startsWith("POST https://api.housecallpro.com/lead_sources")), false);
  });
});

test("prepareHandymanHcpPayload drops a source Housecall Pro will not save", async () => {
  const previous = process.env.HCP_API_KEY;
  process.env.HCP_API_KEY = "test-key-do-not-use";
  try {
    const built = build({ pageUrl: PAGE });
    assert.equal(built.ok, true);
    const calls = [];
    await prepareHandymanHcpPayload(built.body, async (url, init) => {
      calls.push(`${(init && init.method) || "GET"} ${String(url)}`);
      const collection = lookupCollection(url);
      assert.ok(collection);
      return lookupResponse(collection, [], 404);
    });
    assert.equal(Object.hasOwn(built.body, "lead_source"), false);
    assert.equal(Object.hasOwn(built.body.customer, "lead_source"), false);
    assert.match(built.body.customer.notes, /Good Life Handyman Landing Page/);
    assert.match(built.body.customer.notes, /LP-Handyman/);
    assert.equal(calls.some((call) => call.includes("/leads")), false);
  } finally {
    if (previous === undefined) delete process.env.HCP_API_KEY;
    else process.env.HCP_API_KEY = previous;
  }
});
