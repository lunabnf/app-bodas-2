import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import EmptyState from "../components/EmptyState";
import { demoWeddingTime, getDemoWeddingDate } from "../eventSite/demoWedding";
import { getWeddingSettings } from "../services/weddingSettingsService";

type Target = { date: Date; label: string };

/** Fecha de los ajustes de la boda. Sin fecha, la demo usa la suya y una boda real no muestra ninguna. */
function readTarget(isDemoWedding: boolean): Target | null {
  const settings = getWeddingSettings();
  const useDemoDate = !settings.fecha && isDemoWedding;
  const day = useDemoDate ? getDemoWeddingDate() : settings.fecha;
  const time = settings.hora || (useDemoDate ? demoWeddingTime : "");
  const date = new Date(`${day}T${time || "00:00"}:00`);
  if (!day || Number.isNaN(date.getTime())) return null;
  return {
    date,
    label: date.toLocaleString("es-ES", { dateStyle: "long", ...(time ? { timeStyle: "short" } : {}) }),
  };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export default function CountdownPage() {
  const { slug } = useParams();
  const [target] = useState(() => readTarget(slug === "demo"));

  if (!target) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-6">
        <h1 className="text-2xl font-semibold mb-3">Cuenta atrás</h1>
        <EmptyState
          eyebrow="Próximamente"
          title="Fecha por confirmar"
          description="La cuenta atrás empezará cuando los novios publiquen la fecha de la boda."
        />
      </div>
    );
  }
  return <Countdown target={target} />;
}

function Countdown({ target }: { target: Target }) {
  const [now, setNow] = useState<Date>(() => new Date());

  // Tick por segundo
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const diff = useMemo(() => {
    const ms = Math.max(0, target.date.getTime() - now.getTime());
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return { days, hours, minutes, seconds };
  }, [target, now]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6">
      <h1 className="text-2xl font-semibold mb-3">Cuenta atrás</h1>

      <p className="mb-4 text-sm opacity-80">
        Fecha de la boda: {target.label}
      </p>

      <section className="flex flex-wrap gap-3">
        <Box label="Días" value={String(diff.days)} />
        <Box label="Horas" value={pad(diff.hours)} />
        <Box label="Minutos" value={pad(diff.minutes)} />
        <Box label="Segundos" value={pad(diff.seconds)} />
      </section>
    </div>
  );
}

function Box({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-[140px] flex-1 sm:flex-none text-center rounded-2xl border border-white/15 bg-white/10 backdrop-blur-md shadow-xl px-6 py-5 ring-1 ring-white/10/50 transition-transform duration-200 hover:-translate-y-0.5">
      <div className="text-5xl font-bold leading-none tracking-tight">{value}</div>
      <div className="mt-1 text-xs opacity-80">{label}</div>
    </div>
  );
}
