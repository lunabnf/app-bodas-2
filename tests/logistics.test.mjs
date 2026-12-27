// Regresiones de alojamientos y transporte contra el SQL real, en memoria (PGlite).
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
]) {
  const sql = await readFile(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");
  await db.exec(sql.replace("create extension if not exists pgcrypto;", ""));
}
const WEDDING = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ADMIN = "11111111-1111-4111-8111-111111111111",
  ANA = "33333333-3333-4333-8333-333333333333",
  LUIS = "44444444-4444-4444-8444-444444444444";
await db.exec(`insert into auth.users values('${ADMIN}','a@example.test');
 insert into public.weddings(id,slug,event_name,status) values('${WEDDING}','boda-a','A','active');
 insert into app_private.wedding_admins values('${ADMIN}','${WEDDING}');`);

let user = ADMIN;
async function rpc(name, args) {
  try {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ""]);
    await db.exec("set role " + (user ? "authenticated" : "anon"));
    const names = Object.keys(args);
    const values = Object.values(args).map((x) => (x !== null && typeof x === "object" ? JSON.stringify(x) : x));
    const result = await db.query(
      `select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(",")}) as data`, values);
    return { data: result.rows[0].data, error: null };
  } catch (e) {
    return { data: null, error: { message: e.message } };
  }
}

const store = new Map();
globalThis.localStorage = globalThis.sessionStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
  clear: () => store.clear(),
  key: (i) => [...store.keys()][i] ?? null,
  get length() { return store.size; },
};
globalThis.window = { localStorage, sessionStorage, location: { pathname: "/w/boda-a/admin", hostname: "localhost", search: "" } };
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  appType: "custom",
  optimizeDeps: { noDiscovery: true },
});
after(async () => { await vite.close(); await db.close(); });
const load = (name) => vite.ssrLoadModule("/src/" + name + ".ts");
const { supabaseConfig } = await load("services/supabaseConfig");
supabaseConfig.enabled = true;
supabaseConfig.client = { rpc };
const persistence = await load("services/eventPersistenceService");
const scope = await load("services/eventScopeService");
const storage = await load("lib/storage");
const catalog = await load("application/adminCatalogService");
const lodgings = await load("services/alojamientosService");
const transport = await load("services/transporteService");
const save = persistence.persistEventAction;

async function open(token = null) {
  user = token ? null : ADMIN;
  const admin = token === null;
  window.location.pathname = `/w/boda-a${admin ? "/admin" : ""}`;
  const { data, error } = await rpc("get_wedding_state", { p_slug: "boda-a", p_admin: admin, p_token: token });
  assert.equal(error, null, error?.message);
  const context = { eventId: WEDDING, slug: "boda-a", coupleLabel: "A", admin, token };
  scope.activateEventScope(context);
  persistence.hydrateEventPersistence(context, data);
}
const guest = (token, nombre) => ({
  id: token, token, nombre, tipo: "Adulto", grupo: "Familia", grupoTipo: "otros", estado: "confirmado",
  esAdulto: true, invitationToken: token, invitationRole: "titular", personaEstado: "confirmada",
  accessState: "activado", assignmentState: "sin_asignar", menuEstado: "adulto",
});
const trip = (id) => ({
  id, titulo: id, nombre: id, origen: "A", destino: "B", fecha: "2027-05-01", horaSalida: "17:00",
  plazasDisponibles: 5, plazasOcupadas: 0, capacidad: 5, estado: "activo",
});
const profile = (token) => ({
  id: "transport-profile-" + token, guestToken: token, guestName: "x", transportId: "", seats: 2, peopleCount: 2,
  needsTransport: true, direction: "ambas", origin: "Hotel", reducedMobility: true, childSeat: false,
  comments: "Nota", status: "pendiente", hasCarOffer: false, offeredSeats: 0, createdAt: 1, updatedAt: 1,
});
const occupied = async () =>
  Object.fromEntries((await transport.obtenerTransportes()).map((x) => [x.id, x.plazasOcupadas]));

await open();
await save(async () => {
  storage.writeStorage(scope.scopedStorageKey("wedding.invitados"), [guest(ANA, "Ana"), guest(LUIS, "Luis")]);
  storage.writeStorage(scope.scopedStorageKey("wedding.invitations"), [ANA, LUIS].map((token) => ({
    id: token, holderToken: token, status: "confirmada", linkedGuestTokens: [token], attendees: [], responseCount: 1, updatedAt: 1,
  })));
  await transport.guardarTransportes([trip("ida"), trip("vuelta")]);
});

test("editing a lodging is accepted by the server and survives reload without duplicates", async () => {
  await open();
  const created = await save(() => catalog.saveLodgingOption({ ...catalog.createEmptyLodgingDraft(), nombre: "Hotel" }));
  await save(() => catalog.saveLodgingOption({ ...created, nombre: "Hotel editado" }));
  await open();
  assert.deepEqual((await lodgings.obtenerAlojamientos()).map((x) => [x.id, x.nombre]), [[created.id, "Hotel editado"]]);
});

test("a guest keeps profile, outbound and return bookings after reload", async () => {
  await open(ANA);
  await save(() => transport.reservarTransporte("ida", profile(ANA)));
  await save(() => transport.reservarTransporte("vuelta", profile(ANA)));
  await open(ANA);
  const own = await transport.obtenerSolicitudesTransportePorInvitado(ANA);
  assert.deepEqual(own.map((x) => x.transportId).sort(), ["", "ida", "vuelta"]);
  assert.equal(own.find((x) => x.transportId === "").origin, "Hotel");
  assert.deepEqual(await occupied(), { ida: 2, vuelta: 2 });
});

test("admins see seats from every guest and cancellations release them", async () => {
  await open(LUIS);
  await save(() => transport.reservarTransporte("ida", profile(LUIS)));
  await open();
  assert.deepEqual(await occupied(), { ida: 4, vuelta: 2 });
  await open(ANA);
  await save(() => transport.borrarSolicitudTransporte(ANA, "ida"));
  await open();
  assert.deepEqual(await occupied(), { ida: 2, vuelta: 2 });
});

test("guests use the occupancy provided by the server for other guests' seats", async () => {
  await open();
  await save(async () => transport.guardarTransporte((await transport.obtenerTransportes())[0]));
  await open(ANA);
  assert.deepEqual(await occupied(), { ida: 2, vuelta: 2 });
  await assert.rejects(
    save(() => transport.reservarTransporte("ida", { ...profile(ANA), peopleCount: 4 })), /Solo quedan 3/);
});

test("deleting a trip removes its bookings and keeps guest profiles", async () => {
  await open();
  await save(() => transport.borrarTransporte("ida"));
  await open();
  assert.deepEqual(await occupied(), { vuelta: 2 });
  const rows = await transport.obtenerSolicitudesTransporte();
  assert.deepEqual(rows.filter((x) => x.guestToken === LUIS).map((x) => x.id), ["transport-profile-" + LUIS]);
  assert.equal(rows.filter((x) => x.guestToken === ANA).length, 2);
});
