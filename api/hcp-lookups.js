// Housecall Pro stores lead_source and tags as lookups. A name that is not
// already on the account is rejected on Create Lead. These helpers register a
// missing name, then tell the caller to drop it when registration fails so
// the lead itself can still be created.
//
// Same idea as ensureHcpLookup in the main site (src/lib/hcp-lookups.ts).

const HCP_ORIGIN = "https://api.housecallpro.com";
const nativeFetch = globalThis.fetch;

export function guardedHcpFetch(url, init) {
  if (process.env.NODE_ENV === "test" && globalThis.fetch === nativeFetch) {
    const error = new Error("Refusing live Housecall Pro call from tests.");
    error.code = "HCP_TEST_GUARD";
    throw error;
  }
  return globalThis.fetch(url, init);
}

function hcpHeaders() {
  return {
    Authorization: `Bearer ${process.env.HCP_API_KEY}`,
    Accept: "application/json",
    "Content-Type": "application/json"
  };
}

function readName(item) {
  if (!item || typeof item !== "object") return null;
  const name = item.name;
  return typeof name === "string" && name.trim() ? name : null;
}

export function readHcpLookupPage(data, collection) {
  if (Array.isArray(data)) {
    return {
      names: data.flatMap((item) => {
        const name = readName(item);
        return name ? [name] : [];
      }),
      totalPages: null
    };
  }
  if (!data || typeof data !== "object") {
    return { names: [], totalPages: null };
  }
  const rawList = data[collection];
  const names = Array.isArray(rawList)
    ? rawList.flatMap((item) => {
        const name = readName(item);
        return name ? [name] : [];
      })
    : [];
  const total = data.total_pages;
  return {
    names,
    totalPages: typeof total === "number" && Number.isFinite(total) ? total : null
  };
}

async function listLookupNames(collection, fetchImpl) {
  const names = [];
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetchImpl(
      `${HCP_ORIGIN}/${collection}?page=${page}&page_size=100`,
      { headers: hcpHeaders() }
    );
    if (!response.ok) {
      console.error(`HCP ${collection} LIST:`, response.status);
      return page === 1 ? null : names;
    }
    const parsed = readHcpLookupPage(await response.json(), collection);
    const before = names.length;
    for (const name of parsed.names) {
      if (!names.includes(name)) names.push(name);
    }
    if (parsed.names.length === 0 || names.length === before) break;
    if (parsed.totalPages !== null && page >= parsed.totalPages) break;
  }
  return names;
}

// True when the name is already saved or was just created.
export async function ensureHcpLookup(collection, name, fetchImpl = guardedHcpFetch) {
  const apiKey = process.env.HCP_API_KEY;
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!apiKey || !trimmed) return false;

  try {
    const existing = await listLookupNames(collection, fetchImpl);
    if (existing?.includes(trimmed)) return true;

    const created = await fetchImpl(`${HCP_ORIGIN}/${collection}`, {
      method: "POST",
      headers: hcpHeaders(),
      body: JSON.stringify({ name: trimmed })
    });
    console.log(`HCP ${collection} CREATE:`, created.status);
    if (created.ok) return true;

    const again = await listLookupNames(collection, fetchImpl);
    return again?.includes(trimmed) ?? false;
  } catch (error) {
    if (error && error.code === "HCP_TEST_GUARD") throw error;
    console.error(`HCP ${collection} ENSURE ERROR:`, error && error.code ? error.code : "HCP_LOOKUP_ERROR");
    return false;
  }
}

export function leadPayloadHasSource(payload) {
  if (!payload || typeof payload !== "object") return false;
  if (Object.prototype.hasOwnProperty.call(payload, "lead_source")) return true;
  const customer = payload.customer;
  return Boolean(
    customer &&
      typeof customer === "object" &&
      Object.prototype.hasOwnProperty.call(customer, "lead_source")
  );
}

export function dropLeadSource(payload) {
  if (!payload || typeof payload !== "object") return payload;
  delete payload.lead_source;
  if (payload.customer && typeof payload.customer === "object") {
    delete payload.customer.lead_source;
  }
  return payload;
}

// Registers the form lead source and any nurture tag. Drops a lookup Housecall
// Pro would reject so Create Lead can still succeed. Notes keep the page name.
export async function prepareHandymanHcpPayload(payload, fetchImpl = guardedHcpFetch) {
  const source = typeof payload.lead_source === "string" ? payload.lead_source : "";
  if (source) {
    const ready = await ensureHcpLookup("lead_sources", source, fetchImpl);
    if (!ready) {
      console.error("HCP HANDYMAN LEAD SOURCE UNRESOLVED");
      dropLeadSource(payload);
    }
  }

  const tags = Array.isArray(payload.tags)
    ? payload.tags.filter((tag) => typeof tag === "string" && tag.trim().length > 0)
    : [];
  if (tags.length === 0) return payload;

  const kept = [];
  for (const tag of tags) {
    if (await ensureHcpLookup("tags", tag, fetchImpl)) kept.push(tag);
  }
  payload.tags = kept;
  if (payload.customer && typeof payload.customer === "object") {
    payload.customer.tags = [...kept];
  }
  return payload;
}
