"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Brain, Loader2, CheckCircle2, CalendarCheck } from "lucide-react";

interface Cita { date: string; time: string; duration: number; type: string; location: string; status: string; therapist: string; patient: string }

const TIPO: Record<string, string> = { sesion: "sesión", evaluacion: "evaluación", grupal: "sesión grupal", reunion: "reunión" };

export default function ConfirmarCitaPage() {
  const { id } = useParams<{ id: string }>();
  const sp = useSearchParams();
  const t = sp.get("t") ?? "";
  const [cita, setCita] = useState<Cita | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/citas/confirmar?id=${id}&t=${encodeURIComponent(t)}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) { setError(d.error ?? "Este enlace no es válido."); return; } setCita(d); })
      .catch(() => setError("No se pudo cargar la sesión."))
      .finally(() => setLoading(false));
  }, [id, t]);

  const confirmar = async () => {
    setSaving(true); setError("");
    const r = await fetch(`/api/citas/confirmar?id=${id}&t=${encodeURIComponent(t)}`, { method: "POST" });
    const d = await r.json();
    setSaving(false);
    if (!r.ok) { setError(d.error ?? "No se pudo confirmar."); return; }
    setCita((prev) => (prev ? { ...prev, status: d.status } : prev));
  };

  const fecha = cita ? new Date(`${cita.date}T00:00:00`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }) : "";
  const confirmada = cita?.status === "confirmada";
  const cerrada = cita && ["asistio", "no_asistio", "cancelada"].includes(cita.status);

  return (
    <div className="min-h-dvh bg-slate-50 py-8 px-4">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-md mx-auto">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center"><Brain className="w-5 h-5 text-white" /></div>
          <span className="font-bold text-slate-800">TOdo Therapy</span>
        </div>
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-violet-400" /></div>
        ) : !cita ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-rose-600 text-sm">{error}</div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8">
            <div className="flex items-start gap-3 mb-4">
              <CalendarCheck className="w-5 h-5 text-violet-500 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-bold text-slate-800">Confirmar asistencia</h1>
                <p className="text-sm text-slate-500 mt-0.5">{TIPO[cita.type] ?? "sesión"} de {cita.patient} con {cita.therapist}</p>
              </div>
            </div>
            <div className="bg-violet-50 border border-violet-100 rounded-xl px-4 py-3 text-center mb-5">
              <p className="font-bold text-violet-800 capitalize">{fecha}</p>
              <p className="text-sm text-violet-700">{cita.time} hrs · {cita.duration} min{cita.location ? ` · ${cita.location}` : ""}</p>
            </div>
            {confirmada ? (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-emerald-900">Asistencia confirmada</p>
                  <p className="text-sm text-emerald-800 mt-0.5">Tu terapeuta ya lo sabe. Si al final no pueden ir, avísale con anticipación.</p>
                </div>
              </div>
            ) : cerrada ? (
              <p className="text-sm text-slate-500 text-center">Esta sesión ya pasó o fue cancelada. Si tienes dudas, escríbele a tu terapeuta.</p>
            ) : (
              <>
                {error && <p className="text-sm text-rose-600 mb-3">{error}</p>}
                <button onClick={confirmar} disabled={saving} className="w-full bg-gradient-to-r from-violet-500 to-purple-600 text-white font-semibold px-6 py-3 rounded-xl hover:from-violet-400 hover:to-purple-500 disabled:opacity-50 transition-all flex items-center justify-center gap-2">
                  {saving ? <><Loader2 className="w-4 h-4 animate-spin" /> Confirmando...</> : <><CheckCircle2 className="w-4 h-4" /> Sí, vamos a asistir</>}
                </button>
                <p className="text-[11px] text-slate-400 mt-3 text-center">Con un clic queda confirmada y tu terapeuta lo ve en su agenda. No reemplaza el registro de asistencia del día.</p>
              </>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
