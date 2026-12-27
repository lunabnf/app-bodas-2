// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getGuestSeatingView } from "./application/guestSeatingService";
import { activateEventScope } from "./services/eventScopeService";
import { hydrateEventPersistence, persistEventAction, type EventSnapshot } from "./services/eventPersistenceService";
import { supabaseConfig } from "./services/supabaseConfig";
import { defaultWeddingSettings, saveWeddingSettings } from "./services/weddingSettingsService";

// Recorre el SQL del repositorio en una base local en memoria. No usa Supabase.
const WEDDING = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN = "11111111-1111-4111-8111-111111111111";
const HOLDER = "33333333-3333-4333-8333-333333333333";
const COMPANION = "55555555-5555-4555-8555-555555555555";
const OTHER = "44444444-4444-4444-8444-444444444444";
const PENDING = "66666666-6666-4666-8666-666666666666";

const migrations = import.meta.glob<string>("../supabase/migrations/*.sql", {
  query: "?raw", import: "default", eager: true,
});
const db = new PGlite();
let user = "";

async function rpc(name: string, args: Record<string, unknown>) {
  try {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    await db.exec(`set role ${user ? "authenticated" : "anon"}`);
    const params = Object.keys(args).map((key, index) => `${key} => $${index + 1}`);
    const values = Object.values(args).map((value) =>
      value !== null && typeof value === "object" ? JSON.stringify(value) : value
    );
    const result = await db.query<{ data: unknown }>(`select public.${name}(${params.join(",")}) as data`, values);
    return { data: result.rows[0]?.data ?? null, error: null };
  } catch (error) {
    return { data: null, error: { message: (error as Error).message } };
  }
}

async function open(token: string | null, admin = false) {
  user = admin ? ADMIN : "";
  vi.stubGlobal("window", { location: { pathname: `/w/boda-a${admin ? "/admin" : ""}` } });
  const { data, error } = await rpc("get_wedding_state", { p_slug: "boda-a", p_admin: admin, p_token: token });
  if (error) throw new Error(error.message);
  const scope = { eventId: WEDDING, slug: "boda-a", coupleLabel: "A", admin, token };
  activateEventScope(scope);
  hydrateEventPersistence(scope, data as EventSnapshot);
}

async function saveAsAdmin(settings: Partial<typeof defaultWeddingSettings>) {
  await open(null, true);
  await persistEventAction(() => saveWeddingSettings({ ...defaultWeddingSettings, ...settings }));
}

function guest(token: string, nombre: string, extra: Record<string, unknown> = {}) {
  return {
    id: token, token, nombre, tipo: "Adulto", grupo: "", grupoTipo: "otros", estado: "confirmado",
    invitationToken: token, invitationRole: "titular", accessState: "activado", ...extra,
  };
}
function table(id: string, nombre: string, invitadosTokens: string[], captainToken: string | null = null) {
  return {
    id, nombre, tipoMesa: "redonda", capacidad: 8, orden: Number(id), templateCategory: "personalizado",
    collapsed: false, invitadosTokens, captainToken,
  };
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth,public to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
  // Las claves salen ordenadas por nombre, que es el orden de las migraciones.
  for (const sql of Object.values(migrations)) {
    await db.exec(sql.replace("create extension if not exists pgcrypto;", ""));
  }
  await db.exec(`insert into auth.users values('${ADMIN}','admin@example.test');
    insert into public.weddings(id,slug,event_name,status) values('${WEDDING}','boda-a','A','active');
    insert into app_private.wedding_admins values('${ADMIN}','${WEDDING}');`);

  Object.assign(supabaseConfig, { enabled: true, client: { rpc } });
  await open(null, true);
  const { error } = await rpc("save_wedding_state", {
    p_wedding_id: WEDDING, p_revision: 0, p_admin: true, p_token: null,
    p_changes: {
      "wedding.invitados": [
        guest(HOLDER, "Titular", { mesa: "1" }),
        guest(COMPANION, "Acompañante", { mesa: "1", invitationToken: HOLDER, invitationRole: "acompanante" }),
        guest(OTHER, "Otra persona", { mesa: "2" }),
        guest(PENDING, "Pendiente", { estado: "pendiente" }),
      ],
      "wedding.tables": [table("1", "Olivo", [HOLDER, COMPANION], HOLDER), table("2", "Azahar", [OTHER], OTHER)],
      "wedding.invitations": [HOLDER, OTHER].map((token) => ({
        holderToken: token, status: "confirmada", attendees: [], responseCount: 1, updatedAt: 1,
        linkedGuestTokens: token === HOLDER ? [HOLDER, COMPANION] : [OTHER],
      })),
    },
  });
  if (error) throw new Error(error.message);
}, 60_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await db.close();
});

describe("mesas del invitado con el SQL del repositorio", () => {
  it("el titular ve su mesa y no recibe los nombres de las demás", async () => {
    await saveAsAdmin({});
    await open(HOLDER);
    const view = await getGuestSeatingView();
    expect(view).toEqual({
      status: "ready", namesAreLimited: true, hasOwnTable: true,
      tables: [
        {
          id: "1", nombre: "Olivo", isOwn: true, captainToken: HOLDER,
          guests: [{ token: HOLDER, nombre: "Titular" }, { token: COMPANION, nombre: "Acompañante" }],
        },
        { id: "2", nombre: "Azahar", isOwn: false, captainToken: null, guests: [] },
      ],
    });
  });

  it("distingue visitas sin invitación e invitados sin confirmar", async () => {
    await saveAsAdmin({});
    await open(null);
    expect(await getGuestSeatingView()).toEqual({ status: "needs_invitation" });
    await open(PENDING);
    expect(await getGuestSeatingView()).toEqual({ status: "needs_confirmation" });
  });

  it.each(["Europe/Madrid", "America/Mexico_City"])("navegador y servidor abren a la vez en %s", async (zone) => {
    vi.stubEnv("TZ", zone);
    // Hora local del dispositivo, como la escribe <input type="datetime-local">.
    const localTime = (minutes: number) =>
      new Date(Date.now() + minutes * 60_000).toLocaleString("sv-SE").replace(" ", "T").slice(0, 16);
    try {
      await saveAsAdmin({ mesasVisibilityMode: "scheduled", mesasPublishAt: localTime(-5) });
      await open(HOLDER);
      expect((await getGuestSeatingView()).status).toBe("ready");

      await saveAsAdmin({ mesasVisibilityMode: "scheduled", mesasPublishAt: localTime(5) });
      await open(HOLDER);
      expect((await getGuestSeatingView()).status).toBe("unpublished");
      const { data } = await rpc("get_wedding_state", { p_slug: "boda-a", p_admin: false, p_token: HOLDER });
      expect((data as EventSnapshot).documents["wedding.tables"]).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
