"use client";

import { motion } from "framer-motion";
import {
  Users, Calendar, CheckSquare, Bell, Clock, ArrowUpRight,
  Activity, Wallet, Megaphone,
} from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/lib/useCurrentUser";

interface CenterHome {
  role: string;
  centerName: string;
  today: { id: number; title: string; time: string; type: string; therapistEmail: string; aDomicilio: boolean; direccion: string }[];
  overdueTasks: { id: number; title: string; due: string; assignedTo: string }[];
  withoutSessions: { id: number; name: string; therapistEmail: string; last: string }[];
  withoutSessionsCount: number;
  credits?: { disponibles: number; incluidos: number };
  pendingAmount?: number;
  pendingSessions?: number;
  packagesEnding?: number;
}

interface Aviso {
  id: string; title: string; body: string; authorName: string;
  createdAt: string; read: boolean; readCount: number;
}

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08 } },
};
const item = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};

interface Patient {
  id: number;
  name: string;
  age: number;
  diagnosis: string;
  status?: string;
  createdAt?: string;
}

function money(amount: number, currency: string): string {
  const locale = currency === "ARS" ? "es-AR" : currency === "COP" ? "es-CO" : currency === "USD" ? "en-US" : "es-CL";
  const decimals = currency === "USD" ? 2 : 0;
  return `${currency} ${amount.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

const patientStatusBadge: Record<string, { label: string; cls: string }> = {
  activo: { label: "Activo", cls: "bg-emerald-100 text-emerald-600" },
  evaluacion: { label: "Evaluación", cls: "bg-blue-100 text-blue-600" },
  alta: { label: "Alta", cls: "bg-slate-100 text-slate-500" },
};

interface Task {
  id: number;
  title: string;
  priority: string;
  due?: string;
  status: string;
}

interface Appointment {
  id: number;
  date: string;
  time: string;
  title: string;
  type: string;
  status: string;
  patientId: number | null;
}

export default function InicioPage() {
  const router = useRouter();
  const { name, email } = useCurrentUser();

  const [profileName, setProfileName] = useState("");
  const [finance, setFinance] = useState<{ invoicedMonth: number; pendingTotal: number; currency: string } | null>(null);
  const [sessionsWeek, setSessionsWeek] = useState(0);
  const [sessionsMonth, setSessionsMonth] = useState(0);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  // Con quién más pasa cada niño hoy (otras terapeutas del Centro)
  const [contextoHoy, setContextoHoy] = useState<{ patientId: number; time: string; therapist: string; specialty: string }[]>([]);
  useEffect(() => {
    const d = new Date();
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    fetch(`/api/appointments/context?date=${key}`).then((r) => r.json()).then((c) => setContextoHoy(Array.isArray(c) ? c : [])).catch(() => {});
  }, []);
  // Centro: pulso del día y avisos de la Administradora
  const [home, setHome] = useState<CenterHome | null>(null);
  const [avisos, setAvisos] = useState<Aviso[]>([]);

  useEffect(() => {
    if (!email) return;
    const enc = encodeURIComponent(email);
    Promise.all([
      fetch(`/api/patients?createdBy=${enc}`).then((r) => r.json()),
      fetch(`/api/tasks?createdBy=${enc}`).then((r) => r.json()),
      fetch(`/api/appointments?createdBy=${enc}`).then((r) => r.json()),
    ]).then(([p, t, a]) => {
      setPatients(Array.isArray(p) ? p : []);
      setTasks(Array.isArray(t) ? t : []);
      setAppointments(Array.isArray(a) ? a : []);
      // Sesiones de la semana a partir de las citas ya realizadas
      const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - 7);
      if (Array.isArray(a)) {
        setSessionsWeek(a.filter((x: { date: string; status?: string }) => {
          const d = new Date(x.date + "T00:00:00");
          return d >= weekStart && d <= new Date() && x.status !== "cancelada";
        }).length);
      }
    }).catch(() => {});
    // El nombre del perfil es la fuente de verdad para el saludo
    fetch("/api/users/me").then((r) => r.json()).then((u) => { if (u?.name) setProfileName(u.name); }).catch(() => {});
    // Resumen económico del mes (facturado y por cobrar)
    fetch("/api/finance").then((r) => r.json()).then((d) => {
      if (d?.currency) setFinance({ invoicedMonth: d.invoicedMonth, pendingTotal: d.pendingTotal, currency: d.currency });
      if (Array.isArray(d?.byPatient)) setSessionsMonth(d.byPatient.reduce((acc: number, p: { sessionsMonth: number }) => acc + p.sessionsMonth, 0));
    }).catch(() => {});
    fetch("/api/center/home").then((r) => (r.ok ? r.json() : null)).then((d) => setHome(d)).catch(() => {});
    fetch("/api/center/announcements").then((r) => (r.ok ? r.json() : [])).then((d) => setAvisos(Array.isArray(d) ? d : [])).catch(() => {});
  }, [email]);

  const marcarLeido = async (id: string) => {
    setAvisos((prev) => prev.map((a) => (a.id === id ? { ...a, read: true } : a)));
    await fetch(`/api/center/announcements/${id}`, { method: "POST" });
  };

  // Prioriza el nombre guardado en el perfil sobre el de la sesión
  const displayName = profileName || name;
  const firstName = displayName && displayName !== "Usuario" ? displayName.split(" ")[0] : "";

  const now = new Date();
  const weekEnd = new Date(now); weekEnd.setDate(now.getDate() + 7);
  const aptsThisWeek = appointments.filter((a) => {
    const d = new Date(a.date); return d >= now && d <= weekEnd;
  }).length;
  const hoyKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const agendaHoy = appointments.filter((a) => a.date === hoyKey && a.status !== "cancelada").sort((a, b) => a.time.localeCompare(b.time));
  const aptsToday = agendaHoy.length;
  const pendingTasks = tasks.filter((t) => t.status !== "completada").length;
  // Citas futuras de los próximos 7 días que aún no se realizan
  const aptsPending = appointments.filter((a) => {
    const d = new Date(a.date + "T00:00:00");
    return d >= now && d <= weekEnd;
  }).length;
  const activePatients = patients.filter((p) => (p.status ?? "activo") === "activo").length;
  const overdueTasks = tasks.filter((t) => {
    if (!t.due || t.status === "completada") return false;
    return new Date(t.due + "T23:59:59") < now;
  }).length;

  const statsData = [
    { label: "Sesiones esta semana", value: String(sessionsWeek), change: `${sessionsMonth} este mes`, icon: Activity, color: "from-violet-500 to-purple-600", bg: "bg-violet-50", text: "text-violet-600", href: "/dashboard/usuarios" },
    { label: "Sesiones de hoy", value: String(aptsToday), change: `${aptsPending} pendientes esta semana`, icon: Calendar, color: "from-blue-500 to-indigo-600", bg: "bg-blue-50", text: "text-blue-600", href: "/dashboard/calendario" },
    { label: "Usuarios activos", value: String(activePatients), change: `${patients.length} en total`, icon: Users, color: "from-emerald-500 to-teal-600", bg: "bg-emerald-50", text: "text-emerald-600", href: "/dashboard/usuarios" },
    { label: "Facturado del mes", value: finance ? money(finance.invoicedMonth, finance.currency) : "—", change: finance && finance.pendingTotal > 0 ? `${money(finance.pendingTotal, finance.currency)} por cobrar` : "sin deuda pendiente", icon: Wallet, color: "from-amber-500 to-orange-500", bg: "bg-amber-50", text: "text-amber-600", href: "/dashboard/facturacion" },
  ];

  // Gráfico: últimos 6 meses. Las sesiones se cuentan por la fecha de la cita y
  // los usuarios por su fecha de creación (no el total actual repetido en cada mes).
  const chartData = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const mes = d.toLocaleString("es-CL", { month: "short" });
    const sameMonth = (value?: string) => {
      if (!value) return false;
      const parsed = new Date(value.length === 10 ? value + "T00:00:00" : value);
      if (isNaN(parsed.getTime())) return false;
      return parsed.getFullYear() === d.getFullYear() && parsed.getMonth() === d.getMonth();
    };
    const sesiones = appointments.filter((a) => sameMonth(a.date)).length;
    const pacientes = patients.filter((p) => sameMonth(p.createdAt)).length;
    return { mes: mes.charAt(0).toUpperCase() + mes.slice(1), sesiones, pacientes };
  });

  const recentPatients = patients.slice(-4).reverse();
  const upcomingTasks = tasks.filter((t) => t.status !== "completada").slice(0, 3);

  return (
    <motion.div
      variants={container}
      initial="hidden"
      animate="show"
      className="space-y-6 max-w-7xl mx-auto"
    >
      {/* Avisos del Centro sin leer */}
      {avisos.filter((a) => !a.read).length > 0 && (
        <motion.div variants={item} className="space-y-2">
          {avisos.filter((a) => !a.read).map((a) => (
            <div key={a.id} className="bg-violet-50 border border-violet-200 rounded-2xl px-4 py-3 flex items-start gap-3">
              <Megaphone className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-violet-900">{a.title}</p>
                {a.body && <p className="text-xs text-violet-800 mt-0.5 whitespace-pre-wrap">{a.body}</p>}
                <p className="text-[11px] text-violet-500 mt-1">{a.authorName}</p>
              </div>
              <button onClick={() => marcarLeido(a.id)} className="text-[11px] font-semibold text-violet-700 bg-white border border-violet-200 px-2.5 py-1 rounded-lg hover:bg-violet-100 transition-colors shrink-0">
                Entendido
              </button>
            </div>
          ))}
        </motion.div>
      )}

      {/* Pulso del Centro */}
      {home && home.role !== "individual" && (
        <motion.div variants={item} className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: home.role === "administradora" ? "Sesiones hoy en el Centro" : "Tus sesiones de hoy", value: String(home.today.length), tone: "text-violet-700", bg: "bg-violet-50", icon: Calendar },
            { label: "Tareas atrasadas", value: String(home.overdueTasks.length), tone: "text-amber-700", bg: "bg-amber-50", icon: CheckSquare },
            { label: "Sin sesión en 2 semanas", value: String(home.withoutSessionsCount), tone: "text-rose-700", bg: "bg-rose-50", icon: Users },
            home.role === "administradora"
              ? { label: "Créditos de IA", value: `${home.credits?.disponibles ?? 0}`, tone: "text-emerald-700", bg: "bg-emerald-50", icon: Activity }
              : { label: "Pacientes a tu cargo", value: String(patients.length), tone: "text-emerald-700", bg: "bg-emerald-50", icon: Users },
          ].map((c) => (
            <div key={c.label} className="bg-white rounded-2xl border border-slate-200/60 p-4">
              <div className={`w-9 h-9 ${c.bg} rounded-xl flex items-center justify-center mb-2.5`}>
                <c.icon className={`w-4 h-4 ${c.tone}`} />
              </div>
              <p className={`text-2xl font-bold ${c.tone}`}>{c.value}</p>
              <p className="text-[11px] text-slate-500 mt-0.5 leading-tight">{c.label}</p>
            </div>
          ))}
        </motion.div>
      )}

      {/* Agenda de hoy, con las de domicilio marcadas */}
      {home && home.today.length > 0 && (
        <motion.div variants={item} className="bg-white rounded-2xl border border-slate-200/60 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-2">
            <Clock className="w-4 h-4 text-violet-500" />
            <h3 className="text-sm font-bold text-slate-800">Hoy</h3>
          </div>
          <div className="divide-y divide-slate-100">
            {home.today.map((c) => (
              <div key={c.id} className="px-4 py-2.5 flex items-center gap-3">
                <span className="text-sm font-bold text-slate-700 w-12 shrink-0">{c.time}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700 truncate">{c.title}</p>
                  {c.aDomicilio && c.direccion && (
                    <p className="text-[11px] text-amber-600 truncate">A domicilio · {c.direccion}</p>
                  )}
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 shrink-0">{c.type}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Welcome */}
      <motion.div variants={item} className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">
            {now.getHours() < 12 ? "Buenos días" : now.getHours() < 20 ? "Buenas tardes" : "Buenas noches"}{firstName ? <>, <span className="text-violet-600">{firstName}</span></> : ""} 👋
          </h2>
          <p className="text-slate-500 mt-0.5">Aquí tienes el resumen de tu práctica clínica</p>
        </div>
        <div className="hidden sm:flex items-center gap-2 bg-violet-50 border border-violet-200/60 rounded-xl px-4 py-2">
          <Activity className="w-4 h-4 text-violet-500" />
          <span className="text-sm font-medium text-violet-600">Sistema activo</span>
        </div>
      </motion.div>

      {/* Stats grid */}
      <motion.div variants={item} className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statsData.map((stat) => (
          <button
            key={stat.label}
            onClick={() => router.push(stat.href)}
            className="bg-white rounded-2xl p-5 border border-slate-200/60 hover:border-violet-200 hover:shadow-lg hover:shadow-violet-500/5 transition-all duration-300 group text-left cursor-pointer w-full"
          >
            <div className="flex items-center justify-between mb-4">
              <div className={`w-10 h-10 ${stat.bg} rounded-xl flex items-center justify-center`}>
                <stat.icon className={`w-5 h-5 ${stat.text}`} />
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-violet-400 transition-colors" />
            </div>
            <p className={`text-2xl font-bold bg-gradient-to-r ${stat.color} bg-clip-text text-transparent`}>
              {stat.value}
            </p>
            <p className="text-sm font-medium text-slate-600 mt-0.5">{stat.label}</p>
            <p className="text-xs text-slate-400 mt-1">{stat.change}</p>
          </button>
        ))}
      </motion.div>

      {/* Chart + Patients */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chart */}
        <motion.div variants={item} className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/60 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-semibold text-slate-800">Actividad Clínica</h3>
              <p className="text-xs text-slate-400 mt-0.5">Sesiones y usuarios últimos 6 meses</p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-slate-500">
                <span className="w-3 h-0.5 bg-violet-500 rounded inline-block" /> Sesiones
              </span>
              <span className="flex items-center gap-1.5 text-slate-500">
                <span className="w-3 h-0.5 bg-indigo-400 rounded inline-block" /> Usuarios
              </span>
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={chartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="gradSesiones" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gradPacientes" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.12} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="mes" tick={{ fontSize: 12, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ background: "#1e293b", border: "none", borderRadius: "12px", color: "#f8fafc", fontSize: 12 }}
                cursor={{ stroke: "#8b5cf6", strokeWidth: 1, strokeDasharray: "4 4" }}
              />
              <Area type="monotone" dataKey="sesiones" stroke="#8b5cf6" strokeWidth={2} fill="url(#gradSesiones)" dot={false} />
              <Area type="monotone" dataKey="pacientes" stroke="#6366f1" strokeWidth={2} fill="url(#gradPacientes)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </motion.div>

        {/* Tu agenda de hoy: lo primero que mira una terapeuta en el celular */}
        <motion.div variants={item} className="bg-white rounded-2xl border border-slate-200/60 p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-semibold text-slate-800">Tu agenda de hoy</h3>
            <button onClick={() => router.push("/dashboard/calendario")} className="text-xs bg-violet-100 text-violet-700 font-medium px-2.5 py-1 rounded-lg hover:bg-violet-200 transition-colors">
              {agendaHoy.length} {agendaHoy.length === 1 ? "sesión" : "sesiones"}
            </button>
          </div>
          {agendaHoy.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-6">Hoy no tienes sesiones agendadas.</p>
          ) : (
            <div className="space-y-2">
              {agendaHoy.map((a) => {
                const seq = contextoHoy.filter((c) => a.patientId && c.patientId === a.patientId);
                return (
                  <div key={a.id} className="flex items-start gap-3 rounded-xl border border-slate-100 px-3 py-2.5">
                    <span className="text-sm font-bold text-violet-700 w-12 shrink-0">{a.time}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-700 truncate">{a.title}</p>
                      <p className="text-[11px] text-slate-400 capitalize">{a.type}{a.status === "confirmada" ? " · ✅ confirmada por la familia" : ""}</p>
                      {seq.length > 0 && (
                        <p className="text-[11px] text-teal-700 mt-0.5">También hoy: {seq.map((c) => `${c.time} con ${c.therapist}${c.specialty ? ` (${c.specialty})` : ""}`).join(" · ")}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>

        {/* Upcoming tasks */}
        <motion.div variants={item} className="bg-white rounded-2xl border border-slate-200/60 p-6">
          <div className="flex items-center justify-between mb-5">
            <h3 className="font-semibold text-slate-800">Tareas Pendientes</h3>
            <span className="text-xs bg-amber-100 text-amber-600 font-medium px-2.5 py-1 rounded-lg">
              {upcomingTasks.length} pendientes
            </span>
          </div>
          <div className="space-y-3">
            {upcomingTasks.length === 0 && (
              <p className="text-sm text-slate-400 text-center py-4">Sin tareas pendientes</p>
            )}
            {upcomingTasks.map((task) => (
              <div key={task.id} className="flex items-start gap-3 p-3 rounded-xl hover:bg-slate-50 transition-colors group cursor-pointer">
                <div className={`mt-0.5 w-2 h-2 rounded-full shrink-0 ${
                  task.priority === "alta" ? "bg-red-400" :
                  task.priority === "media" ? "bg-amber-400" : "bg-emerald-400"
                }`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate">{task.title}</p>
                  <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {task.due ? new Date(task.due + "T00:00:00").toLocaleDateString("es-CL", { day: "2-digit", month: "short" }) : "Sin fecha"}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <button onClick={() => router.push("/dashboard/tareas")} className="mt-4 w-full text-sm font-medium text-violet-600 hover:text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-xl py-2.5 transition-colors">
            Ver todas las tareas
          </button>
        </motion.div>
      </div>

      {/* Recent patients */}
      <motion.div variants={item} className="bg-white rounded-2xl border border-slate-200/60">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h3 className="font-semibold text-slate-800">Usuarios Recientes</h3>
          <button onClick={() => router.push("/dashboard/usuarios")} className="text-sm text-violet-600 hover:text-violet-700 font-medium flex items-center gap-1">
            Ver todos <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="divide-y divide-slate-100">
          {recentPatients.length === 0 && (
            <p className="text-sm text-slate-400 text-center py-8">Aún no hay usuarios registrados</p>
          )}
          {recentPatients.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between px-6 py-4 hover:bg-slate-50/80 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-4">
                <div className="w-9 h-9 bg-gradient-to-br from-violet-500 to-purple-600 rounded-xl flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {p.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-700">{p.name}</p>
                  <p className="text-xs text-slate-400">{p.age} años · {p.diagnosis}</p>
                </div>
              </div>
              <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${(patientStatusBadge[p.status ?? ""] ?? patientStatusBadge.activo).cls}`}>
                {(patientStatusBadge[p.status ?? ""] ?? patientStatusBadge.activo).label}
              </span>
            </div>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}
