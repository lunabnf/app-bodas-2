import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createServer } from "vite";

class Storage {
  data = new Map();
  get length() {
    return this.data.size;
  }
  key(i) {
    return [...this.data.keys()][i] ?? null;
  }
  getItem(key) {
    return this.data.get(key) ?? null;
  }
  setItem(key, value) {
    this.data.set(key, String(value));
  }
  removeItem(key) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
}
globalThis.localStorage = new Storage();
globalThis.sessionStorage = new Storage();
globalThis.window = {
  localStorage: globalThis.localStorage,
  sessionStorage: globalThis.sessionStorage,
  location: { hostname: "localhost", pathname: "/w/boda-a/admin", search: "" },
};
localStorage.setItem(
  "wedding.auth",
  JSON.stringify({
    role: "super_admin",
    esAdmin: true,
    esSuperAdmin: true,
    esOwner: true,
    invitado: null,
  }),
);
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const { supabaseConfig } = await server.ssrLoadModule(
  "/src/services/supabaseConfig.ts",
);
const { useAuth, watchAdminSession, revalidateAdminSession } = await server.ssrLoadModule(
  "/src/store/useAuth.ts",
);
const { readAdminAccess } = await server.ssrLoadModule(
  "/src/services/adminAuthService.ts",
);
const { removeLegacyAdminCredentials } = await server.ssrLoadModule(
  "/src/services/ownerEventsService.ts",
);
const userId = "11111111-1111-4111-8111-111111111111";
const eventId = "22222222-2222-4222-8222-222222222222";
let globalAdmin = false;
let user = { id: userId };
let getUser;
let rpc;
let callback;
let client;

beforeEach(() => {
  globalAdmin = false;
  user = { id: userId };
  getUser = async () => ({ data: { user }, error: null });
  rpc = async (_name, args) => ({
    data:
      args.p_slug === "boda-a"
        ? {
            userId,
            role: globalAdmin ? "super_admin" : "event_admin",
            event: { eventId, slug: "boda-a", coupleLabel: "A" },
          }
        : args.p_slug === null && globalAdmin
          ? { userId, role: "super_admin", event: null }
          : null,
    error: null,
  });
  client = {
    auth: {
      getUser: (...args) => getUser(...args),
      signInWithPassword: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: (listener) => {
        callback = listener;
        return {
          data: {
            subscription: {
              unsubscribe() {
                callback = null;
              },
            },
          },
        };
      },
    },
    rpc: (...args) => rpc(...args),
  };
  supabaseConfig.client = client;
});

test("legacy localStorage roles never restore administrator access", () => {
  assert.equal(useAuth.getState().esSuperAdmin, false);
  assert.equal(useAuth.getState().esAdmin, false);
  assert.equal(localStorage.getItem("wedding.auth"), null);
});

test("missing Supabase denies access even on localhost", async () => {
  supabaseConfig.client = null;
  await assert.rejects(readAdminAccess("boda-a"));
  await assert.rejects(
    useAuth.getState().loginBackoffice("backoffice@demo.com", "backoffice"),
  );
});

test("expired or absent Auth identity never reaches the permissions RPC", async () => {
  user = null;
  rpc = () => {
    throw new Error("RPC must not be called");
  };
  await assert.rejects(readAdminAccess("boda-a"), /Inicia sesión/);
});

test("event administrator can enter assigned wedding but not another or backoffice", async () => {
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", " BODA-A ");
  assert.equal(useAuth.getState().esAdmin, true);
  assert.equal(useAuth.getState().currentEventId, eventId);
  await assert.rejects(readAdminAccess("boda-b"), /No tienes permiso/);
  await assert.rejects(readAdminAccess(), /No tienes permiso/);
});

test("platform administrator has explicit backoffice access", async () => {
  globalAdmin = true;
  await useAuth.getState().loginBackoffice("admin@example.test", "test");
  assert.equal(useAuth.getState().esSuperAdmin, true);
  assert.equal(useAuth.getState().currentEventId, null);
});

test("malformed, wrong-user and wrong-wedding permissions fail closed", async () => {
  for (const data of [
    {},
    { userId: eventId, role: "super_admin", event: null },
    {
      userId,
      role: "event_admin",
      event: { eventId, slug: "boda-b", coupleLabel: "B" },
    },
  ]) {
    rpc = async () => ({ data, error: null });
    await assert.rejects(readAdminAccess("boda-a"));
  }
});

test("RPC/network failure clears previous in-memory admin permissions", async () => {
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  rpc = async () => ({ data: null, error: new Error("offline") });
  await assert.rejects(useAuth.getState().authorizeAdmin("boda-a"));
  assert.equal(useAuth.getState().esAdmin, false);
});

test("logout during an in-flight permission check cannot restore administrator", async () => {
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  let finish;
  getUser = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const pending = useAuth.getState().authorizeAdmin("boda-a");
  useAuth.getState().logout();
  finish({ data: { user }, error: null });
  await assert.rejects(pending, /sesión ha cambiado/);
  assert.equal(useAuth.getState().esAdmin, false);
  await assert.rejects(
    useAuth.getState().authorizeAdmin("boda-a"),
    /Inicia sesión/,
  );
});

test("failed remote logout stays blocked until explicit successful sign-in", async () => {
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  client.auth.signOut = async () => ({ error: new Error("offline") });
  useAuth.getState().logout();
  await assert.rejects(useAuth.getState().authorizeAdmin("boda-a"));
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  assert.equal(useAuth.getState().esAdmin, true);
});

test("Auth session events revoke cached privileges and request a route recheck", async () => {
  await useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  const stop = watchAdminSession();
  const revision = useAuth.getState().authRevision;
  callback("SIGNED_OUT");
  assert.equal(useAuth.getState().esAdmin, false);
  assert.ok(useAuth.getState().authRevision > revision);
  stop();
});

test("late administrator signout preserves the selected guest context", async () => {
  const stop = watchAdminSession();
  const guest = {
    token: "guest-token",
    nombre: "Guest",
    tipo: "Adulto",
    grupoTipo: "otros",
  };
  useAuth
    .getState()
    .loginAsGuestForEvent(guest, { eventId, slug: "boda-a", coupleLabel: "A" });
  callback("SIGNED_OUT");
  assert.equal(useAuth.getState().role, "guest");
  assert.equal(useAuth.getState().invitado.token, guest.token);
  assert.equal(useAuth.getState().esAdmin, false);
  stop();
});

test("legacy credential cleanup preserves wedding data without plaintext passwords", () => {
  localStorage.setItem(
    "owner.events",
    JSON.stringify([{ id: "legacy", slug: "old", adminPassword: "secret" }]),
  );
  removeLegacyAdminCredentials();
  assert.deepEqual(JSON.parse(localStorage.getItem("owner.events")), [
    { id: "legacy", slug: "old" },
  ]);
});

test("logout during sign-in cannot be undone by the late authentication response", async () => {
  let finish;
  let started;
  const ready = new Promise((resolve) => {
    started = resolve;
  });
  client.auth.signInWithPassword = () => {
    started();
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  const pending = useAuth
    .getState()
    .loginEventAdmin("admin@example.test", "test", "boda-a");
  await ready;
  useAuth.getState().logout();
  finish({ error: null });
  await assert.rejects(pending, /cancelado/);
  assert.equal(useAuth.getState().esAdmin, false);
});


test("only local development and isolated demo builds can simulate both roles", async () => {
  const previousLocation = window.location;
  try {
    for (const [environment, dev, hostname, remote, allowed, configured = remote] of [
      ["local", true, "localhost", false, true],
      ["local", true, "localhost", true, false],
      ["staging", true, "localhost", false, false],
      ["production", true, "localhost", false, false],
      ["demo", true, "localhost", false, false],
      ["demo", false, "example.test", false, true],
      ["demo", false, "example.test", false, false, true],
      ["demo", false, "example.test", true, false],
      ["production", false, "example.test", false, false],
      ["staging", false, "example.test", false, false],
      ["local", false, "localhost", false, false],
      ["local", true, "example.test", false, false],
    ]) {
      window.location = { hostname, pathname: "/w/demo/admin", search: "?preview=1" };
      const isolated = await createServer({
        configFile: false, envFile: false,
        define: {
          "import.meta.env.VITE_APP_ENV": JSON.stringify(environment),
          "import.meta.env.VITE_ENABLE_DEV_ADMIN_BYPASS": JSON.stringify("true"),
          "import.meta.env.DEV": JSON.stringify(dev),
        },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
        appType: "custom", optimizeDeps: { noDiscovery: true },
      });
      try {
        const { supabaseConfig: config } = await isolated.ssrLoadModule("/src/services/supabaseConfig.ts");
        config.enabled = remote;
        config.configured = configured;
        const access = await isolated.ssrLoadModule("/src/services/devAccessService.ts");
        assert.equal(access.canOpenWeddingAdminInDev("demo"), allowed, `${environment}/${dev}/${hostname}/${remote}`);
        assert.equal(access.canOpenWeddingAdminInDev("boda-a"), false);
        assert.equal(access.canOpenWeddingAdminInDev(), false);
        assert.equal(access.resolvePublicGuestSession(null, "boda-a"), null);
        assert.equal(Boolean(access.resolvePublicGuestSession(null, "demo")), allowed);
      } finally { await isolated.close(); }
    }
  } finally { window.location = previousLocation; }
});

test("invitation IDs remain cryptographic UUIDs when randomUUID is unavailable", async () => {
  const { createId } = await server.ssrLoadModule("/src/lib/id.ts");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const secureCrypto = globalThis.crypto;
  try {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: {
      getRandomValues: secureCrypto.getRandomValues.bind(secureCrypto),
    } });
    const ids = Array.from({ length: 100 }, createId);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    assert.throws(createId, /identificadores seguros/);
  } finally { Object.defineProperty(globalThis, "crypto", descriptor); }
});

test("same identity retains mounted admin state, revoked membership clears it", async () => {
  await useAuth.getState().loginEventAdmin("a@example.test", "test", "boda-a");
  const stop = watchAdminSession();
  const original = useAuth.getState();
  callback("SIGNED_IN", { user });
  await revalidateAdminSession();
  assert.equal(useAuth.getState(), original);
  rpc = async () => ({ data: null, error: null });
  await revalidateAdminSession();
  assert.equal(useAuth.getState().esAdmin, false);
  assert.ok(useAuth.getState().authRevision > original.authRevision);
  stop();
});

test("a late focus check cannot restore a signed-out admin", async () => {
  await useAuth.getState().loginEventAdmin("a@example.test", "test", "boda-a");
  const pending = revalidateAdminSession();
  useAuth.getState().logout();
  await pending;
  assert.equal(useAuth.getState().esAdmin, false);
});

test("publication requires a known status and only allows local demo offline", async () => {
  const { readPublication } = await server.ssrLoadModule("/src/services/publicationService.ts");
  const previous = { ...supabaseConfig };
  try {
    supabaseConfig.enabled = false;
    assert.equal(await readPublication("demo"), "demo");
    assert.equal(await readPublication("boda-a"), "unavailable");
    supabaseConfig.enabled = true;
    for (const status of ["active", "draft", "paused", "other"]) {
      client.from = () => ({ select: () => ({ eq: () => ({
        single: async () => ({ data: { status }, error: null }),
      }) }) });
      assert.equal(await readPublication("boda-a"), status === "other" ? "unavailable" : status);
    }
    client.from = () => { throw new Error("offline"); };
    assert.equal(await readPublication("demo"), "unavailable");
  } finally {
    Object.assign(supabaseConfig, previous);
  }
});
