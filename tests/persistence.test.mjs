import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createServer } from "vite";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; create table auth.users(id uuid primary key,email text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth,public to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
for (const name of [
  "20260320_001_phase_1_1_public_weddings.sql",
  "20261211_001_admin_auth_permissions.sql",
  "20261211_002_event_persistence.sql",
  "20261227_001_rsvp_seats.sql",
  "20261229100000_transport_capacity.sql",
]) {
  if (name === "20261211_002_event_persistence.sql")
    await db.exec(`insert into public.weddings(id,slug,event_name,status) values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','legacy','Legacy','active');
 insert into public.wedding_settings(wedding_id,novio,novia,mostrar_programa) values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Luis','Ana',false);
 insert into public.wedding_program_items(wedding_id,title) values('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Private program');`);
  await db.exec(
    (
      await readFile(
        new URL("../supabase/migrations/" + name, import.meta.url),
        "utf8",
      )
    ).replace("create extension if not exists pgcrypto;", ""),
  );
}
await test("SQL permission matrix rolls back before the persistence fixtures", async () => {
  await db.exec(await readFile(new URL("../supabase/tests/admin_permissions.sql", import.meta.url), "utf8"));
  assert.equal((await db.query("select id from public.weddings where slug like 'security-test-%'")).rows.length, 0);
});

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const U = "11111111-1111-4111-8111-111111111111",
  V = "22222222-2222-4222-8222-222222222222";
const T = "33333333-3333-4333-8333-333333333333",
  O = "44444444-4444-4444-8444-444444444444",
  C = "55555555-5555-4555-8555-555555555555";
await db.exec(`insert into auth.users values('${U}','a@example.test'),('${V}','b@example.test');
 insert into public.weddings(id,slug,event_name,status) values('${A}','boda-a','A','active'),('${B}','boda-b','B','active');
 insert into app_private.wedding_admins values('${U}','${A}'),('${V}','${B}');`);
let user = U;
async function rpc(name, args) {
  try {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user ?? "",
    ]);
    await db.exec("set role " + (user ? "authenticated" : "anon"));
    const names = Object.keys(args),
      values = Object.values(args).map((x) =>
        x !== null && typeof x === "object" ? JSON.stringify(x) : x,
      );
    const result = await db.query(
      `select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(",")}) as data`,
      values,
    );
    return { data: result.rows[0].data, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  }
}
async function ok(name, args) {
  const result = await rpc(name, args);
  assert.equal(result.error, null, result.error?.message);
  return result.data;
}
async function denied(name, args, pattern) {
  const result = await rpc(name, args);
  assert.ok(result.error, "expected denied");
  if (pattern) assert.match(result.error.message, pattern);
}
const state = (slug = "boda-a", admin = true, token = null) =>
  ok("get_wedding_state", { p_slug: slug, p_admin: admin, p_token: token });
async function save(
  changes,
  { id = A, token = null, admin = true, revision } = {},
) {
  const version =
    revision ??
    (await state(id === A ? "boda-a" : "boda-b", admin, token)).revision;
  return ok("save_wedding_state", {
    p_wedding_id: id,
    p_revision: version,
    p_changes: changes,
    p_admin: admin,
    p_token: token,
  });
}
const guest = (token, name, extra = {}) => ({
  id: token,
  token,
  nombre: name,
  tipo: "Adulto",
  grupo: "Familia",
  grupoTipo: "otros",
  estado: "confirmado",
  esAdulto: true,
  invitationToken: token,
  invitationRole: "titular",
  personaEstado: "confirmada",
  accessState: "activado",
  assignmentState: "sin_asignar",
  menuEstado: "adulto",
  ...extra,
});
await save({
  "wedding.invitations": [T, O].map((token) => ({
    id: token,
    holderToken: token,
    status: "confirmada",
    linkedGuestTokens: token === T ? [T, C] : [O],
    attendees: [],
    responseCount: 1,
    updatedAt: 1,
  })),
  "wedding.invitados": [
    guest(T, "Titular", { notaPrivada: "SECRETO" }),
    guest(O, "Otra persona"),
    guest(C, "Acompañante", {
      invitationToken: T,
      invitationRole: "acompanante",
    }),
  ],
});
class Storage {
  data = new Map();
  getItem(k) {
    return this.data.get(k) ?? null;
  }
  setItem(k, v) {
    this.data.set(k, String(v));
  }
  removeItem(k) {
    this.data.delete(k);
  }
  clear() {
    this.data.clear();
  }
  get length() {
    return this.data.size;
  }
  key(i) {
    return [...this.data.keys()][i] ?? null;
  }
}
globalThis.localStorage = new Storage();
globalThis.sessionStorage = new Storage();
globalThis.window = {
  localStorage: globalThis.localStorage,
  sessionStorage: globalThis.sessionStorage,
  location: { pathname: "/w/boda-a/admin", hostname: "localhost", search: "" },
};
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
const load = (name) => vite.ssrLoadModule("/src/" + name + ".ts");
const { supabaseConfig } = await load("services/supabaseConfig");
supabaseConfig.enabled = true;
supabaseConfig.client = { rpc };
const persistence = await load("services/eventPersistenceService"),
  scope = await load("services/eventScopeService");
const storage = await load("lib/storage");
async function open(slug = "boda-a", admin = true, token = null) {
  window.location.pathname = `/w/${slug}${admin ? "/admin" : ""}`;
  const snapshot = await state(slug, admin, token);
  const context = {
    eventId: snapshot.wedding.id,
    slug,
    coupleLabel: snapshot.wedding.coupleLabel,
    admin,
    token,
  };
  scope.activateEventScope(context);
  persistence.hydrateEventPersistence(context, snapshot);
  return snapshot;
}
after(async () => {
  await vite.close();
  await db.close();
});

test("SQL blocks anonymous/private state and cross-wedding admins/tokens", async () => {
  user = U;
  await denied("get_wedding_state", { p_slug: "boda-b", p_admin: true });
  await denied("save_wedding_state", {
    p_wedding_id: B,
    p_revision: 0,
    p_changes: { "wedding.gestion": {} },
    p_admin: true,
  });
  user = null;
  await denied("get_wedding_state", { p_slug: "boda-a", p_admin: true });
  await denied("get_wedding_state", { p_slug: "boda-b", p_token: T });
  const publicView = await state("boda-a", false);
  assert.equal(publicView.documents["wedding.invitados"], undefined);
  const own = await state("boda-a", false, T);
  assert.equal(own.documents["wedding.invitados"].length, 2);
  assert.ok(!JSON.stringify(own).includes("SECRETO"));
  assert.ok(!JSON.stringify(own).includes(O));
  const companion = await state("boda-a", false, C);
  assert.ok(
    !JSON.stringify(companion).includes(T),
    "companion cannot learn holder bearer token",
  );
  await db.exec("set role anon");
  await assert.rejects(
    db.query("select * from public.wedding_state"),
    /permission denied/,
  );
  await assert.rejects(
    db.query("select admin_email from public.weddings"),
    /permission denied/,
  );
});
test("all wedding documents persist atomically and survive reload; B stays empty", async () => {
  user = U;
  await open();
  const docs = {
    "wedding.gestion": { tasks: [], updatedAt: 10 },
    "wedding.budget.document": { items: [], updatedAt: 11 },
    "wedding.ceremony.layout": {
      layoutType: "two_blocks_center_aisle",
      leftRows: 2,
      rightRows: 2,
      seatsPerRow: 4,
      updatedAt: 1,
    },
    "wedding.alojamientos": [
      {
        id: "hotel",
        nombre: "Hotel A",
        direccion: "Calle A",
        visible: true,
        notasPrivadas: "SECRETO",
      },
    ],
    "wedding.transportes": [
      {
        id: "bus",
        nombre: "Bus",
        origen: "A",
        destino: "B",
        hora: "18:00",
        capacidad: 20,
        plazasOcupadas: 0, // La calcula el servidor.
        notas: "SECRETO",
        estado: "activo",
      },
    ],
    "wedding.transportes.notices": [],
  };
  await persistence.persistEventAction(() => {
    for (const [k, v] of Object.entries(docs))
      storage.writeStorage(scope.scopedStorageKey(k), v);
  });
  persistence.resetEventPersistence();
  const a = await open();
  for (const [k, v] of Object.entries(docs))
    assert.deepEqual(a.documents[k], v);
  user = V;
  const b = await open("boda-b");
  for (const k of Object.keys(docs)) assert.equal(b.documents[k], undefined);
  user = null;
  const publicView = await state("boda-a", false, T);
  assert.ok(!JSON.stringify(publicView).includes("SECRETO"));
  assert.equal(publicView.documents["wedding.budget.document"], undefined);
});
test("stale revision rolls back every staged document without overwriting remote changes", async () => {
  user = U;
  await open();
  const key = scope.scopedStorageKey("wedding.gestion");
  const before = persistence.readEventValue(key);
  await save({ "wedding.gestion": { tasks: [], updatedAt: 99 } });
  await assert.rejects(
    persistence.persistEventAction(() => {
      storage.writeStorage(key, { tasks: [], updatedAt: 123 });
      storage.writeStorage(scope.scopedStorageKey("wedding.budget.document"), {
        items: [],
        updatedAt: 123,
      });
    }),
    /Otra sesión/,
  );
  assert.deepEqual(persistence.readEventValue(key), before);
  assert.equal((await state()).documents["wedding.gestion"].updatedAt, 99);
});
test("route changes invalidate in-flight writes before touching another wedding cache", async () => {
  user = U;
  await open();
  let release;
  const gate = new Promise((r) => (release = r));
  const pending = persistence.persistEventAction(async () => {
    await gate;
    storage.writeStorage(scope.scopedStorageKey("wedding.gestion"), {
      tasks: [],
      updatedAt: 999,
    });
  });
  user = V;
  await open("boda-b");
  release();
  await assert.rejects(pending, /boda ha cambiado/);
  assert.equal(
    persistence.readEventValue(scope.scopedStorageKey("wedding.gestion")),
    undefined,
  );
  assert.equal((await state("boda-b")).documents["wedding.gestion"], undefined);
});
test("real guest chat persists, cannot forge other authors or write private documents", async () => {
  user = null;
  await open("boda-a", false, T);
  const chat = await load("application/chatApplicationService");
  for (const draft of ["Hola", "Segundo mensaje"])
    await persistence.persistEventAction(() =>
      chat.sendGuestChatMessage({
        selectedRoomId: "general",
        draft,
        esAdmin: false,
        invitado: guest(T, "Titular"),
      }),
    );
  const own = await state("boda-a", false, T);
  assert.equal(own.documents["wedding.chat.messages"].length, 2);
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: own.revision,
      p_token: T,
      p_changes: { "wedding.budget.document": { items: [] } },
    },
    /autorizado/,
  );
  const forged = {
    ...own.documents["wedding.chat.messages"][0],
    authorName: "Admin",
    authorType: "admin",
  };
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: own.revision,
      p_token: T,
      p_changes: { "wedding.chat.messages": [forged] },
    },
    /editar mensajes/,
  );
});
test("concurrent guest messages survive once without repeating the action", async () => {
  user = null;
  await open("boda-a", false, T);
  const chat = await load("application/chatApplicationService");
  const key = "wedding.chat.messages";
  await save({ [key]: [{ id: "parallel", authorToken: O, roomId: "general", body: "Otro" }] },
    { admin: false, token: O });
  let calls = 0;
  await persistence.persistEventAction(() => {
    calls++;
    return chat.sendGuestChatMessage({ selectedRoomId: "general", draft: "Mi mensaje",
      esAdmin: false, invitado: guest(T, "Titular") });
  });
  assert.equal(calls, 1);
  const messages = (await state("boda-a", false, T)).documents[key];
  assert.equal(messages.filter(m => m.body === "Mi mensaje").length, 1);
  assert.equal(messages.filter(m => m.id === "parallel").length, 1);
});

test("RSVP retries unrelated changes but never overwrites a newer answer", async () => {
  user = null;
  await open("boda-a", false, O);
  const workflow = await load("services/invitationWorkflowService");
  const reply = note => persistence.persistEventAction(() => workflow.processInvitationRsvp({
    holderToken: O, holderName: "Otra persona", attending: "si", note,
    adults: [{ fullName: "Otra persona", hasAllergy: false, allergies: [] }], children: [],
  }));
  await save({ "wedding.chat.messages": [{ id: "parallel2", authorToken: T, roomId: "general", body: "Hola" }] },
    { admin: false, token: T });
  await reply("Primera");
  const current = await state("boda-a", false, O);
  const key = "wedding.rsvps";
  await save({ [key]: current.documents[key].map(r => ({ ...r, nota: "Más reciente" })) },
    { admin: false, token: O });
  await assert.rejects(reply("Obsoleta"), /Otra sesión/);
  assert.equal((await state("boda-a", false, O)).documents[key][0].nota, "Más reciente");
});

test("guest retry stops at a second conflict or a change of identity", async () => {
  user = null;
  for (const switchGuest of [false, true]) {
    const initial = await open("boda-a", false, T);
    let saves = 0;
    supabaseConfig.client = {
      async rpc(name) {
        if (name === "save_wedding_state") {
          saves++;
          return { error: { message: "revision conflict" } };
        }
        assert.equal(name, "get_wedding_state");
        if (switchGuest) scope.activateEventScope({ ...scope.getEventScope(), token: O });
        return { data: { ...initial, revision: initial.revision + 1 } };
      },
    };
    try {
      const key = scope.scopedStorageKey("wedding.chat.messages");
      await assert.rejects(persistence.persistEventAction(() => {
        storage.writeStorage(key, [...initial.documents["wedding.chat.messages"],
          { id: "retry-once", authorToken: T, roomId: "general", body: "Texto" }]);
      }), switchGuest ? /sesión ha cambiado/ : /Otra sesión/);
      assert.equal(saves, switchGuest ? 1 : 2);
    } finally {
      supabaseConfig.client = { rpc };
    }
  }
  await open("boda-a", false, T);
});

test("guest transport, lodging and votes merge without erasing others", async () => {
  user = U;
  await save({
    "wedding.transportes.requests": [
      {
        id: "other-request",
        guestToken: O,
        status: "asignado",
        assignedTripId: "bus",
      },
    ],
    wedding_musica: [
      {
        id: "song",
        title: "Tema",
        artist: "Grupo",
        proposerGuestToken: O,
        visible: true,
        createdAt: 1,
      },
    ],
  });
  user = null;
  await save(
    {
      "wedding.transportes.requests": [
        {
          id: "mine",
          guestToken: T,
          guestName: "Spoof",
          status: "asignado",
          assignedTripId: "bus",
        },
      ],
      "wedding.alojamientos.requests": [{ id: "mine-hotel", guestToken: T }],
      wedding_musica_votes: [
        { id: "vote", guestToken: T, proposalId: "song", createdAt: 1 },
      ],
    },
    { admin: false, token: T },
  );
  user = U;
  const d = (await state()).documents;
  assert.equal(d["wedding.transportes.requests"].length, 2);
  const mine = d["wedding.transportes.requests"].find((x) => x.id === "mine");
  assert.equal(mine.status, "solicitado");
  assert.equal(mine.assignedTripId, undefined);
  assert.equal(mine.guestName, "Titular");
  user = null;
  const rev = (await state("boda-a", false, T)).revision;
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: rev,
      p_token: T,
      p_changes: {
        "wedding.transportes.requests": [
          { id: "other-request", guestToken: T },
        ],
      },
    },
    /otro invitado/,
  );
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: rev,
      p_token: T,
      p_changes: {
        wedding_musica_votes: [
          { id: "v1", guestToken: T, proposalId: "song" },
          { id: "v2", guestToken: T, proposalId: "song" },
        ],
      },
    },
    /duplicado/,
  );
});
test("photo bytes persist separately; private files and other weddings are denied", async () => {
  user = null;
  await open("boda-a", false, T);
  const photos = await load("services/fotosService");
  await persistence.persistEventAction(() =>
    photos.guardarFotoInvitado({
      id: "photo",
      name: "test.png",
      type: "image/png",
      size: 3,
      dataUrl: "data:image/png;base64,YWJj",
      uploadedByName: "Titular",
      uploadedByToken: T,
      createdAt: 1,
    }),
  );
  await open("boda-a", false, T);
  const rows = await photos.obtenerFotosInvitados();
  assert.equal(rows[0].dataUrl, "data:image/png;base64,YWJj");
  const meta = (await state("boda-a", false, T)).documents[
    "wedding.fotos.invitados"
  ][0];
  assert.equal(meta.dataUrl, "");
  await denied("get_wedding_asset", {
    p_wedding_id: B,
    p_id: meta.assetId,
    p_token: T,
  });
  user = U;
  const fileId = await ok("put_wedding_asset", {
    p_wedding_id: A,
    p_kind: "file",
    p_name: "contract.txt",
    p_mime: "text/plain",
    p_base64: "YWJj",
  });
  user = null;
  await denied(
    "get_wedding_asset",
    { p_wedding_id: A, p_id: fileId, p_token: T },
    /autorizado/,
  );
  const rev = (await state("boda-a", false, O)).revision;
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: rev,
      p_token: O,
      p_changes: {
        "wedding.fotos.invitados": [
          { ...meta, id: "stolen", uploadedByToken: O },
        ],
      },
    },
    /Archivo/,
  );
});
test("actual RSVP workflow commits guests, companions, response and budget together", async () => {
  user = null;
  await open("boda-a", false, T);
  const workflow = await load("services/invitationWorkflowService");
  await persistence.persistEventAction(() =>
    workflow.processInvitationRsvp({
      holderToken: T,
      holderName: "Titular",
      attending: "si",
      adults: [
        { fullName: "Titular", hasAllergy: false, allergies: [] },
        { fullName: "Nuevo acompañante", hasAllergy: false, allergies: [] },
      ],
      children: [],
    }),
  );
  user = U;
  const d = (await state()).documents;
  assert.ok(d["wedding.rsvps"].some((x) => x.guestToken === T));
  assert.ok(
    d["wedding.invitados"].some((x) => x.nombre === "Nuevo acompañante"),
  );
  assert.ok(d["wedding.invitados"].some((x) => x.token === O));
  assert.ok(d["wedding.guest-budget"].totalConfirmados >= 3);
  assert.equal(
    d["wedding.invitados"].find((x) => x.token === T).notaPrivada,
    "SECRETO",
  );
});
test("event creation is remote, grants only creator membership and never trusts contact email or paid plan", async () => {
  user = U;
  const created = await ok("manage_wedding", {
    p_action: "create",
    p_input: {
      slug: "new-event",
      coupleLabel: "New",
      plan: "premium",
      adminEmail: "b@example.test",
    },
  });
  assert.equal(created.plan, "free");
  await state("new-event");
  user = V;
  await denied("get_wedding_state", { p_slug: "new-event", p_admin: true });
  await denied("manage_wedding", { p_action: "list" });
  user = null;
  await denied("manage_wedding", {
    p_action: "create",
    p_input: { slug: "anonymous", coupleLabel: "X" },
  });
});

test("pending or revoked guests cannot read shared chat or upload photos", async () => {
  user = U;
  const snapshot = await state();
  const pending = guest("66666666-6666-4666-8666-666666666666", "Pendiente", {
    estado: "pendiente",
    accessState: "codigo_disponible",
  });
  await save({
    "wedding.invitados": [...snapshot.documents["wedding.invitados"], pending],
  });
  user = null;
  const view = await state("boda-a", false, pending.token);
  assert.equal(view.documents["wedding.chat.messages"], undefined);
  await denied(
    "put_wedding_asset",
    {
      p_wedding_id: A,
      p_kind: "photo",
      p_name: "x.png",
      p_mime: "image/png",
      p_base64: "YWJj",
      p_token: pending.token,
    },
    /autorizado/,
  );
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: view.revision,
      p_token: pending.token,
      p_changes: {
        "wedding.chat.messages": [
          {
            id: "bad",
            authorToken: pending.token,
            roomId: "general",
            body: "x",
          },
        ],
      },
    },
    /Confirma/,
  );
});
test("network errors roll back staged state and run upload cleanup", async () => {
  user = U;
  await open();
  const key = scope.scopedStorageKey("wedding.gestion"),
    before = persistence.readEventValue(key);
  let cleaned = false;
  supabaseConfig.client = {
    rpc: async () => ({
      data: null,
      error: { message: "network unavailable" },
    }),
  };
  try {
    await assert.rejects(
      persistence.persistEventAction(() => {
        persistence.onPersistenceRollback(async () => {
          cleaned = true;
        });
        storage.writeStorage(key, { tasks: [], updatedAt: 999 });
      }),
      /confirmar el guardado/,
    );
    assert.deepEqual(persistence.readEventValue(key), before);
    assert.equal(cleaned, true);
  } finally {
    supabaseConfig.client = { rpc };
  }
});
test("companion cannot promote their role, move tables or read another invitation", async () => {
  user = U;
  const active = (await state()).documents["wedding.invitados"].find(
    (x) => x.invitationRole === "acompanante" && x.estado === "confirmado",
  );
  user = null;
  const view = await state("boda-a", false, active.token);
  const member = view.documents["wedding.invitados"][0];
  await save(
    {
      "wedding.invitados": [
        {
          ...member,
          invitationRole: "titular",
          invitationToken: C,
          mesa: "inventada",
          grupo: "Otro",
        },
      ],
    },
    { admin: false, token: active.token },
  );
  user = U;
  const saved = (await state()).documents["wedding.invitados"].find(
    (x) => x.token === active.token,
  );
  assert.equal(saved.invitationRole, "acompanante");
  assert.equal(saved.invitationToken, T);
  assert.notEqual(saved.mesa, "inventada");
  assert.equal(saved.grupo, "Familia");
});
test("RSVP cancellation removes seats, captain and budget count atomically and revokes token", async () => {
  user = U;
  await save({
    "wedding.tables": [
      {
        id: "table",
        nombre: "Mesa",
        tipoMesa: "redonda",
        capacidad: 10,
        orden: 0,
        templateCategory: "personalizado",
        collapsed: false,
        invitadosTokens: [T, O],
        captainToken: T,
      },
    ],
  });
  user = null;
  await open("boda-a", false, T);
  const workflow = await load("services/invitationWorkflowService");
  await persistence.persistEventAction(() =>
    workflow.processInvitationRsvp({
      holderToken: T,
      holderName: "Titular",
      attending: "no",
      adults: [],
      children: [],
      note: "No podemos ir",
    }),
  );
  await denied(
    "get_wedding_state",
    { p_slug: "boda-a", p_token: T },
    /Invitación/,
  );
  user = U;
  const d = (await state()).documents;
  assert.deepEqual(d["wedding.tables"][0].invitadosTokens, [O]);
  assert.equal(d["wedding.tables"][0].captainToken, null);
  assert.equal(d["wedding.guest-budget"].totalConfirmados, 1);
  assert.equal(
    d["wedding.rsvps"].find((x) => x.guestToken === T).attending,
    "no",
  );
});

test("migration preserves existing settings and hidden program without importing browser leftovers", async () => {
  user = null;
  const snapshot = await state("legacy", false);
  assert.equal(snapshot.documents["wedding.settings"].novio, "Luis");
  assert.equal(snapshot.documents["wedding.programa"], undefined);
  localStorage.setItem(
    "wedding.invitados",
    JSON.stringify([guest(T, "Wrong wedding")]),
  );
  user = V;
  await open("boda-b");
  const guests = await load("services/invitadosService");
  assert.deepEqual(await guests.obtenerInvitados(), []);
});
test("malformed guest fields cannot corrupt shared documents", async () => {
  user = null;
  const snapshot = await state("boda-a", false, O);
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: snapshot.revision,
      p_token: O,
      p_changes: {
        "wedding.invitados": [
          {
            ...snapshot.documents["wedding.invitados"][0],
            nombre: { bad: true },
          },
        ],
      },
    },
    /Tipo inválido/,
  );
  await denied(
    "save_wedding_state",
    {
      p_wedding_id: A,
      p_revision: snapshot.revision,
      p_token: O,
      p_changes: {
        "wedding.invitations": [{ holderToken: O, status: "confirmada" }],
      },
    },
    /Respuesta inválida/,
  );
});

test("admin guest creation and cancellation survive reload without changing the other wedding", async () => {
  user = V;
  const otherBefore = await state("boda-b");
  user = U;
  await open();
  const guestsService = await load("application/adminGuestsService");
  const guests = await load("services/invitadosService");
  const created = await persistence.persistEventAction(() => guestsService.createGuest(
    guests.obtenerInvitadosSync(),
    { ...guestsService.createEmptyGuestDraft(), nombre: "Invitado de prueba", grupo: "Familia" },
  ));
  assert.ok(created);
  assert.equal(created.estado, "pendiente");
  await open();
  assert.equal(guests.obtenerInvitadosSync().find((item) => item.token === created.token)?.estado, "pendiente");
  assert.equal(guests.obtenerInvitadosSync().find((item) => item.token === created.token)?.nombre, created.nombre);
  await persistence.persistEventAction(() => guestsService.removeGuest(created.token, created.nombre));
  await open();
  const cancelled = guests.obtenerInvitadosSync().find((item) => item.token === created.token);
  assert.equal(cancelled?.estado, "rechazado");
  assert.equal(cancelled?.accessState, "bloqueado");
  await denied("get_wedding_state", { p_slug: "boda-a", p_admin: false, p_token: created.token });
  user = V;
  assert.deepEqual(await state("boda-b"), otherBefore);
  user = U;
});

test("two populated weddings retain every module across reloads and reject cross-wedding reads, writes and files", async () => {
  const settings = await load("services/weddingSettingsService");
  const appearance = await load("services/appearanceService");
  const program = await load("services/programaService");
  const budget = await load("services/guestBudgetService");
  const management = await load("services/gestionTasksService");
  const photos = await load("services/fotosService");
  const files = await load("services/archivosService");
  const guests = await load("services/invitadosService");
  const cases = [
    { slug: "boda-a", id: A, user: U, token: "66666666-6666-4666-8666-666666666666", label: "BODA_A", amount: 100 },
    { slug: "boda-b", id: B, user: V, token: "77777777-7777-4777-8777-777777777777", label: "BODA_B", amount: 200 },
  ];
  for (const wedding of cases) {
    user = wedding.user;
    await open(wedding.slug);
    const { token, label, amount } = wedding;
    const bytes = Buffer.from(label).toString("base64");
    wedding.photo = await ok("put_wedding_asset", { p_wedding_id: wedding.id, p_kind: "photo", p_name: label + ".png", p_mime: "image/png", p_base64: bytes });
    wedding.file = await ok("put_wedding_asset", { p_wedding_id: wedding.id, p_kind: "file", p_name: label + ".txt", p_mime: "text/plain", p_base64: bytes });
    // Deliberately reuse row IDs across weddings: only the wedding scope may select data.
    const docs = {
      "wedding.settings": { ...settings.defaultWeddingSettings, novio: label, novia: label, mostrarMesas: true, mostrarPrograma: true },
      "wedding.appearance": { ...appearance.defaultAppearanceSettings, pageTitleRem: 2 + amount / 100 },
      "wedding.programa": { ...program.defaultWeddingProgramDocument, items: [{ ...program.createEmptyProgramItem(0), id: "event", titulo: label, visible: true }] },
      "wedding.invitados": [guest(token, label, { mesa: "table", notaPrivada: "PRIVATE_" + label })],
      "wedding.tables": [{ id: "table", nombre: label, tipoMesa: "redonda", capacidad: 8, orden: 0, templateCategory: "personalizado", collapsed: false, invitadosTokens: [token], captainToken: token }],
      "wedding.invitations": [{ holderToken: token, status: "confirmada", attendees: [], linkedGuestTokens: [token], responseCount: 1, updatedAt: 1 }],
      "wedding.rsvps": [{ guestToken: token, guestName: label, attending: "si", adultos: 1, ninos: 0, detalles: [], timestamp: 1 }],
      "wedding.ceremony.layout": { layoutType: "two_blocks_center_aisle", leftRows: 2, rightRows: 2, seatsPerRow: 4, centerAisleLabel: label, updatedAt: 1 },
      "wedding.gestion": { tasks: [{ ...management.createEmptyGestionTask(0), id: "task", title: label }], updatedAt: 1 },
      "wedding.budget.document": { items: [{ ...budget.createEmptyBudgetItem(0), id: "cost", name: label, plannedAmount: amount }], updatedAt: 1 },
      "wedding.alojamientos": [{ id: "hotel", nombre: label, direccion: label, visible: true }],
      "wedding.alojamientos.requests": [{ id: "interest", guestToken: token, guestName: label, accommodationId: "hotel", lodgingId: "hotel", needsLodging: true, interested: true, persons: 1, createdAt: 1, updatedAt: 1 }],
      "wedding.transportes": [{ id: "bus", titulo: label, nombre: label, origen: label, destino: label, hora: "18:00", capacidad: 10, plazasOcupadas: 0, notas: "", estado: "activo" }],
      "wedding.transportes.requests": [{ id: "request", guestToken: token, guestName: label, transportId: "bus", seats: 1, status: "solicitado", createdAt: 1, updatedAt: 1 }],
      "wedding.transportes.notices": [{ id: "notice", titulo: label, mensaje: label, tipo: "info", fechaHora: "2026-12-16T18:00" }],
      wedding_musica: [{ id: "song", title: label, artist: label, proposerGuestToken: token, visible: true, createdAt: 1 }],
      wedding_musica_votes: [{ id: "vote", proposalId: "song", guestToken: token, createdAt: 1 }],
      "wedding.chat.rooms": [{ id: "general", name: label, audience: "all", createdAt: 1, updatedAt: 1 }],
      "wedding.chat.messages": [{ id: "message", roomId: "general", authorType: "guest", authorName: label, authorToken: token, body: label, createdAt: 1 }],
      "wedding.fotos.invitados": [{ id: "photo", name: label + ".png", type: "image/png", size: label.length, dataUrl: "", assetId: wedding.photo, uploadedByName: label, uploadedByToken: token, createdAt: 1 }],
      "wedding.archivos": [{ id: "file", nombre: label + ".txt", tipo: "text/plain", tamaño: label.length, url: "", assetId: wedding.file, carpeta: "General", fecha: "2026-12-16" }],
      wedding_actividad: [{ id: "activity", tipo: "test", mensaje: label, timestamp: 1 }],
      "wedding.logs": [{ id: "log", user: label, action: label, timestamp: 1 }],
    };
    await persistence.persistEventAction(() => {
      for (const [key, value] of Object.entries(docs)) storage.writeStorage(scope.scopedStorageKey(key), value);
    });
    wedding.expected = await state(wedding.slug);
    for (const [key, value] of Object.entries(docs)) assert.deepEqual(wedding.expected.documents[key], value, key);
    assert.equal(wedding.expected.documents["wedding.guest-budget"].totalConfirmados, 1);
    assert.equal(Object.keys(wedding.expected.documents).length, 24);
  }
  for (const wedding of [...cases, ...cases]) {
    user = wedding.user;
    persistence.resetEventPersistence();
    scope.clearEventScope();
    assert.deepEqual(await open(wedding.slug), wedding.expected);
    assert.equal(settings.getWeddingSettings().novio, wedding.label);
    assert.equal(program.getWeddingProgramDocument().items[0].titulo, wedding.label);
    assert.equal(budget.getBudgetDocument().items[0].plannedAmount, wedding.amount);
    assert.equal(guests.obtenerInvitadosSync()[0].token, wedding.token);
    const checks = [
      ["services/mesasService", "obtenerMesas", "nombre", wedding.label],
      ["services/alojamientosService", "obtenerAlojamientos", "nombre", wedding.label],
      ["services/alojamientosService", "obtenerSolicitudesAlojamiento", "guestToken", wedding.token],
      ["services/transporteService", "obtenerTransportes", "nombre", wedding.label],
      ["services/transporteService", "obtenerSolicitudesTransporte", "guestToken", wedding.token],
      ["services/transporteService", "obtenerAvisosTransporte", "titulo", wedding.label],
      ["services/musicaService", "obtenerSongProposals", "title", wedding.label],
      ["services/musicaService", "obtenerSongVotes", "guestToken", wedding.token],
      ["services/chatService", "getChatRooms", "name", wedding.label],
      ["services/chatService", "getChatMessages", "body", wedding.label],
      ["services/actividadService", "obtenerActividad", "mensaje", wedding.label],
      ["services/logsService", "obtenerLogs", "action", wedding.label],
      ["services/rsvpService", "obtenerTodosLosRSVP", "guestToken", wedding.token],
    ];
    for (const [module, method, field, expected] of checks) {
      const service = await load(module);
      const rows = await service[method]();
      assert.equal(rows.length, 1, module);
      assert.equal(rows[0][field], expected, module);
    }
    assert.equal(management.getGestionDocument().tasks.find((task) => task.id === "task")?.title, wedding.label);
    assert.equal(appearance.getAppearanceSettings().pageTitleRem, 2 + wedding.amount / 100);

    assert.equal((await photos.obtenerFotosInvitados())[0].dataUrl, "data:image/png;base64," + Buffer.from(wedding.label).toString("base64"));
    assert.equal((await files.obtenerArchivos())[0].url, "data:text/plain;base64," + Buffer.from(wedding.label).toString("base64"));
    const other = cases.find((entry) => entry.id !== wedding.id);
    await denied("get_wedding_state", { p_slug: other.slug, p_admin: true });
    await denied("save_wedding_state", { p_wedding_id: other.id, p_revision: other.expected.revision, p_admin: true, p_changes: { "wedding.settings": { novio: "forged" } } });
    await denied("get_wedding_asset", { p_wedding_id: other.id, p_id: other.file });
    user = null;
    await denied("get_wedding_state", { p_slug: other.slug, p_token: wedding.token });
    await denied("save_wedding_state", { p_wedding_id: other.id, p_revision: other.expected.revision, p_token: wedding.token, p_changes: { "wedding.chat.messages": [] } });
    await denied("get_wedding_asset", { p_wedding_id: other.id, p_id: other.photo, p_token: wedding.token });
    const own = await state(wedding.slug, false, wedding.token);
    assert.ok(!JSON.stringify(own).includes(other.token));
    assert.ok(!JSON.stringify(own).includes("PRIVATE_"));
    assert.equal(own.documents["wedding.archivos"], undefined);
    assert.equal(own.documents["wedding.budget.document"], undefined);
  }
  // Deleting an identically named file in A must not remove B's metadata or bytes.
  user = U;
  await open();
  await persistence.persistEventAction(() => files.eliminarArchivo("file"));
  await open();
  assert.deepEqual(await files.obtenerArchivos(), []);
  await denied("get_wedding_asset", { p_wedding_id: A, p_id: cases[0].file });
  user = V;
  assert.deepEqual(await open("boda-b"), cases[1].expected);
  assert.equal((await files.obtenerArchivos()).length, 1);
});

test("asset downloads discard late responses after changing wedding or access context", async () => {
  const assets = await load("services/eventAssetsService");
  user = U;
  await open();
  const id = await ok("put_wedding_asset", {
    p_wedding_id: A, p_kind: "file", p_name: "isolation.txt",
    p_mime: "text/plain", p_base64: Buffer.from("WEDDING_A_ONLY").toString("base64"),
  });
  const response = await rpc("get_wedding_asset", { p_wedding_id: A, p_id: id, p_token: null });
  assert.equal(response.error, null);
  for (const destination of ["other-wedding", "public-view"]) {
    user = U;
    await open();
    let release;
    supabaseConfig.client = { rpc: () => new Promise(resolve => { release = resolve; }) };
    const pending = assets.readEventAsset(id);
    supabaseConfig.client = { rpc };
    try {
      if (destination === "other-wedding") {
        user = V;
        await open("boda-b");
      } else {
        user = null;
        await open("boda-a", false);
      }
      release(response);
      await assert.rejects(pending, /cambiado/);
    } finally {
      release(response);
      supabaseConfig.client = { rpc };
    }
  }
  user = U;
  await open();
  assert.equal(await assets.readEventAsset(id), response.data);
});

test("file preparation cancels on wedding changes and enforces the upload limit", async () => {
  const assets = await load("services/eventAssetsService");
  const OriginalReader = globalThis.FileReader;
  let reader;
  globalThis.FileReader = class {
    constructor() { reader = this; }
    readAsDataURL() {}
  };
  try {
    user = U;
    await open();
    const pending = assets.fileDataUrl({ size: 10 });
    user = V;
    await open("boda-b");
    reader.result = "data:text/plain;base64,QQ==";
    reader.onload();
    await assert.rejects(pending, /cambiado/);
    const current = assets.fileDataUrl({ size: 10 });
    reader.result = "data:text/plain;base64,Qg==";
    reader.onload();
    assert.equal(await current, "data:text/plain;base64,Qg==");
    await assert.rejects(assets.fileDataUrl({ size: 8 * 1024 * 1024 + 1 }), /8 MB/);
  } finally {
    if (OriginalReader === undefined) delete globalThis.FileReader;
    else globalThis.FileReader = OriginalReader;
  }
});
test("invitation fixes hold on the server: children-only RSVP, removed companion and reopened rejection", async () => {
  const slug = "boda-invitaciones";
  await db.exec("reset role");
  await db.exec(`insert into public.weddings(id,slug,event_name,status) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','${slug}','I','active');
 insert into app_private.wedding_admins values('${U}','cccccccc-cccc-4ccc-8ccc-cccccccccccc');`);
  const workflow = await load("services/invitationWorkflowService");
  const admins = await load("application/adminGuestsService");
  const act = persistence.persistEventAction;
  const asAdmin = async (action) => {
    user = U;
    await open(slug);
    return act(action);
  };
  const adult = (fullName) => ({ fullName, hasAllergy: false, allergies: [] });
  const holder = await asAdmin(() =>
    admins.createGuest([], {
      nombre: "Ana",
      tipo: "Adulto",
      grupo: "Familia",
      grupoTipo: "otros",
      estado: "pendiente",
      mesa: "",
    }),
  );
  const respond = async (attending, adults = [], children = []) => {
    user = null;
    await open(slug, false, holder.token);
    return act(() =>
      workflow.processInvitationRsvp({
        holderToken: holder.token,
        holderName: "Ana",
        attending,
        adults: adults.map(adult),
        children: children.map(adult),
      }),
    );
  };
  const documents = async () => {
    user = U;
    return (await state(slug)).documents;
  };
  const named = (docs, name) =>
    docs["wedding.invitados"].find((guest) => guest.nombre === name);

  await assert.rejects(respond("si"), /al menos una persona/);
  assert.equal(named(await documents(), "Ana").estado, "pendiente");

  await respond("si", ["Ana"]);
  user = U;
  const seated = await state(slug);
  await save({
    "wedding.invitados": seated.documents["wedding.invitados"].map(g => ({
      ...g, mesa: "A", assignmentState: "asignada", ceremonySeat: { row: 1, seat: 1 },
    })),
    "wedding.tables": [{ id: "A", invitadosTokens: [holder.token], captainToken: holder.token }],
  }, { id: seated.wedding.id, revision: seated.revision });
  assert.equal((await documents())["wedding.tables"][0].captainToken, holder.token);
  await respond("si", [], ["Lucía"]);
  let docs = await documents();
  assert.equal(named(docs, "Ana").mesa, undefined);
  assert.equal(named(docs, "Ana").ceremonySeat, undefined);
  assert.equal(named(docs, "Ana").assignmentState, "sin_asignar");
  assert.equal(docs["wedding.tables"][0].captainToken, null);
  assert.deepEqual(docs["wedding.tables"][0].invitadosTokens, []);
  assert.equal(named(docs, "Ana").tipo, "Adulto");
  assert.equal(docs["wedding.guest-budget"].adultosConfirmados, 0);
  assert.equal(docs["wedding.guest-budget"].ninosConfirmados, 1);

  await respond("si", ["Ana", "Pedro"], ["Lucía"]);
  const pedro = named(await documents(), "Pedro").token;
  await asAdmin(() => admins.removeGuest(pedro, "Pedro"));
  await respond("si", ["Ana"], ["Lucía"]);
  docs = await documents();
  assert.equal(named(docs, "Pedro"), undefined);
  assert.equal(docs["wedding.guest-budget"].totalConfirmados, 2);

  const lucia = named(docs, "Lucía").token;
  await respond("no");
  user = null;
  await denied("get_wedding_state", { p_slug: slug, p_token: holder.token }, /Invitación/);
  assert.equal(
    await asAdmin(() => admins.reopenGuestInvitation(holder.token, "Ana")),
    true,
  );
  await respond("si", ["Ana"], ["Lucía"]);
  docs = await documents();
  assert.equal(named(docs, "Ana").estado, "confirmado");
  assert.equal(named(docs, "Lucía").token, lucia);
  assert.equal(docs["wedding.invitados"].length, 2);
});

const busWedding = async (id, slug, seats) => {
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
  await db.exec("reset role");
  await db.query("insert into public.weddings(id,slug,event_name,status) values($1,$2,$2,'active')", [id, slug]);
  await db.query("insert into app_private.wedding_admins values($1,$2)", [U, id]);
  const write = async (changes, token = null) => {
    user = token ? null : U;
    const { revision } = await state(slug, !token, token);
    return rpc("save_wedding_state", {
      p_wedding_id: id, p_revision: revision, p_changes: changes, p_admin: !token, p_token: token,
    });
  };
  const trip = (extra = {}) => ({ id: "bus", nombre: "Bus", estado: "activo", plazasDisponibles: seats, plazasOcupadas: 0, ...extra });
  const reserve = (token, count, extra = {}) => ({
    id: `${token}-bus`, guestToken: token, transportId: "bus", seats: count, peopleCount: count,
    needsTransport: true, status: "solicitado", ...extra,
  });
  const created = await write({
    "wedding.invitados": [guest(first, "Primera"), guest(second, "Segunda")],
    "wedding.invitations": [first, second].map((holderToken) => ({ holderToken, status: "confirmada" })),
    "wedding.transportes": [trip()],
  });
  assert.equal(created.error, null, created.error?.message);
  const occupied = async (token = null) => {
    user = token ? null : U;
    return (await state(slug, !token, token)).documents["wedding.transportes"][0].plazasOcupadas;
  };
  return { first, second, write, trip, reserve, occupied };
};
const requests = "wedding.transportes.requests";

test("the server enforces trip capacity and publishes the real occupancy to every guest", async () => {
  const { first, second, write, trip, reserve, occupied } = await busWedding(
    "c0000000-0000-4000-8000-000000000001", "aforo", 3);
  assert.equal((await write({ [requests]: [reserve(first, 2)] }, first)).error, null);
  assert.equal(await occupied(second), 2);
  assert.match((await write({ [requests]: [reserve(second, 2)] }, second)).error.message, /Quedan 1/);
  assert.equal((await write({ [requests]: [reserve(second, 1)] }, second)).error, null);
  assert.match((await write({ [requests]: [reserve(second, 2)] }, second)).error.message, /Quedan 0/);
  for (const seats of [0, 0.5])
    assert.match((await write({ [requests]: [reserve(second, seats)] }, second)).error.message, /cuántas plazas/);

  // The couple may reduce the bus; guests can then keep or release seats, never add them.
  assert.equal((await write({ "wedding.transportes": [trip({ plazasDisponibles: 1 })] })).error, null);
  assert.equal(await occupied(), 3);
  assert.equal((await write({ [requests]: [reserve(first, 1)] }, first)).error, null);
  assert.equal((await write({ [requests]: [] }, second)).error, null);
  assert.equal(await occupied(first), 1);

  assert.equal((await write({ "wedding.transportes": [trip({ plazasDisponibles: 9, estado: "cancelado" })] })).error, null);
  assert.match((await write({ [requests]: [reserve(second, 1)] }, second)).error.message, /no admite reservas/);
});

test("seats follow the assigned trip and return when a guest declines", async () => {
  const { first, second, write, trip, reserve, occupied } = await busWedding(
    "c0000000-0000-4000-8000-000000000002", "aforo-rechazo", 1);
  const profile = { ...reserve(first, 1), id: `transport-profile-${first}`, transportId: "" };
  assert.equal((await write({ [requests]: [profile, reserve(first, 1)] }, first)).error, null);
  assert.equal((await write({ "wedding.transportes": [trip(), trip({ id: "bus-2" })],
    [requests]: [profile, reserve(first, 1, { assignedTripId: "bus-2", status: "asignado" })] })).error, null);
  assert.equal(await occupied(), 0);
  assert.equal((await write({ [requests]: [reserve(second, 1)] }, second)).error, null);

  user = U;
  const people = (await state("aforo-rechazo")).documents["wedding.invitados"];
  assert.equal((await write({ "wedding.invitados": people.map((item) =>
    item.token === first ? { ...item, estado: "rechazado", personaEstado: "cancelada" } : item) })).error, null);
  user = U;
  const { documents } = await state("aforo-rechazo");
  assert.deepEqual(documents[requests].map((item) => item.id), [profile.id, `${second}-bus`]);
  assert.deepEqual(documents["wedding.transportes"].map((item) => item.plazasOcupadas), [1, 0]);
});

test("a transport request survives an unrelated save, but not a full bus", async () => {
  const slug = "aforo-reintento", id = "c0000000-0000-4000-8000-000000000003";
  const { first, second, write, reserve, occupied } = await busWedding(id, slug, 1);
  const transport = await load("services/transporteService");
  const book = (token) => persistence.persistEventAction(() =>
    transport.reservarTransporte("bus", { ...reserve(token, 1), id: `transport-profile-${token}`, transportId: "" }));
  const message = (token, name) => ({ "wedding.chat.messages": [
    { id: `${name}-chat`, authorToken: token, roomId: "general", body: "Hola" }] });

  user = null;
  await open(slug, false, first);
  assert.equal((await write(message(second, "a"), second)).error, null);
  await book(first);
  assert.equal(await occupied(), 1);

  // Second guest opened the page before the last seat was taken.
  assert.equal((await write({ [requests]: [] }, first)).error, null);
  user = null;
  await open(slug, false, second);
  assert.equal((await write({ [requests]: [reserve(first, 1)] }, first)).error, null);
  user = null;
  await assert.rejects(book(second), /No hay plazas suficientes/);
  assert.equal(await occupied(), 1);
});

test("the capacity rollback restores the previous save function", async () => {
  const read = async (path) => readFile(new URL("../supabase/" + path, import.meta.url), "utf8");
  const name = "20261229100000_transport_capacity.sql";
  const saveSource = async () =>
    (await db.query("select prosrc from pg_proc where proname='save_wedding_state'")).rows[0].prosrc;
  await db.exec("reset role");
  const current = await saveSource();
  await db.exec(await read("rollback/" + name));
  const original = (await read("migrations/20261211_002_event_persistence.sql"))
    .split("create function public.save_wedding_state(")[1].split("$$")[1];
  assert.equal(await saveSource(), original);
  await db.exec(await read("migrations/" + name));
  assert.equal(await saveSource(), current);
});
