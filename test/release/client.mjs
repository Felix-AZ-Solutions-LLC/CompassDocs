/** A signed-in person without a browser: `call("GET", "/api/…")` → { status, body }. */
export async function person(base, username, password) {
  let cookie = "";
  const call = async (method, path, body) => {
    const form = body instanceof FormData;
    const r = await fetch(base + path, {
      method,
      redirect: "manual",
      headers: { origin: base, ...(cookie ? { cookie } : {}), ...(body && !form ? { "content-type": "application/json" } : {}) },
      body: body && !form ? JSON.stringify(body) : body,
    });
    const set = r.headers.getSetCookie().map((c) => c.split(";")[0]);
    if (set.length) cookie = set.join("; ");
    const text = await r.text();
    let parsed = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* a page */
    }
    return { status: r.status, body: parsed };
  };
  const r = await call("POST", "/api/auth/login", { username, password });
  if (r.status !== 200) throw new Error(`${username} could not sign in: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return { call, cookie: () => cookie };
}

export function must(ok, what, detail) {
  if (!ok) throw new Error(`${what}${detail === undefined ? "" : `: ${JSON.stringify(detail).slice(0, 400)}`}`);
  console.log(`✓ ${what}`);
}
