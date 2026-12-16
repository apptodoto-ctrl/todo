"use client";

import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Plus, Clock, MapPin, CheckSquare, Bell, Pencil, Trash2, Building2 } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { format, startOfMonth, endOfMonth, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths, startOfWeek, endOfWeek, addWeeks, subWeeks, addDays, subDays } from "date-fns";
import { es } from "date-fns/locale";
import { useCurrentUser } from "@/lib/useCurrentUser";
import TimeGrid from "@/components/calendar/TimeGrid";
import { seriesOccurrences } from "@/lib/appointmentSeries";

const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

interface CalEvent {
  id?: number;
  date: Date;
  title: string;
  time: string;
  type: string;
  location: string;
  duration: number;
  status: string;
  patientId: number | null;
  createdBy?: string;
  value?: number | null;
}

const statusBadges: Record<string, { label: string; cls: string }> = {
  agendada: { label: "Agendada", cls: "bg-slate-100 text-slate-600" },
  confirmada: { label: "Confirmada", cls: "bg-blue-100 text-blue-700" },
  asistio: { label: "Asistió", cls: "bg-emerald-100 text-emerald-700" },
  no_asistio: { label: "No asistió", cls: "bg-rose-100 text-rose-700" },
  cancelada: { label: "Cancelada", cls: "bg-slate-100 text-slate-400 line-through" },
};

interface CalTask {
  id: number;
  title: string;
  due: string;
  time: string;
  notify: boolean;
  patient?: string;
  priority: string;
  status: string;
}

const typeColors: Record<string, string> = {
  sesion: "bg-violet-200 text-violet-900 border-violet-300",
  evaluacion: "bg-blue-200 text-blue-900 border-blue-300",
  reunion: "bg-emerald-200 text-emerald-900 border-emerald-300",
  grupal: "bg-amber-200 text-amber-900 border-amber-300",
};

const typeDots: Record<string, string> = {
  sesion: "bg-violet-600",
  evaluacion: "bg-blue-600",
  reunion: "bg-emerald-600",
  grupal: "bg-amber-600",
};

const WEEKDAYS = [
  { value: 1, short: "L", label: "Lunes" },
  { value: 2, short: "M", label: "Martes" },
  { value: 3, short: "M", label: "Miércoles" },
  { value: 4, short: "J", label: "Jueves" },
  { value: 5, short: "V", label: "Viernes" },
  { value: 6, short: "S", label: "Sábado" },
  { value: 0, short: "D", label: "Domingo" },
];

export default function CalendarioPage() {
  const [current, setCurrent] = useState(new Date());
  const [selected, setSelected] = useState<Date | null>(new Date());
  const [localEvents, setLocalEvents] = useState<CalEvent[]>([]);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [newEvent, setNewEvent] = useState({ title: "", date: "", time: "10:00", type: "sesion", location: "", duration: 45, patientId: null as number | null, value: "" });
  const [repeatWeeks, setRepeatWeeks] = useState(0);
  // Serie con varios días/horas por semana (ej. martes 17:00 y jueves 15:00)
  const [extraSlots, setExtraSlots] = useState<{ weekday: number; time: string }[]>([]);
  const [patients, setPatients] = useState<{ id: number; name: string; phone?: string; guardianPhone?: string; sessionValue?: number; therapistEmail?: string; extraTherapists?: string[] }[]>([]);
  // La Administradora agenda para una terapeuta concreta; los usuarios se filtran por ella
  const [newTherapist, setNewTherapist] = useState("");
  // Paquetes vigentes: una sesión con paquete no lleva valor propio
  const [packages, setPackages] = useState<{ patientId: number; name: string; remaining: number; status: string; expired: boolean }[]>([]);
  const [tasks, setTasks] = useState<CalTask[]>([]);
  const [editEvent, setEditEvent] = useState<CalEvent | null>(null);
  const [editEventForm, setEditEventForm] = useState({ title: "", date: "", time: "10:00", type: "sesion", location: "", duration: 45, status: "agendada", value: "" });
  const [eventError, setEventError] = useState("");
  const [customName, setCustomName] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  // Vista del calendario: mes (por defecto), semana o día
  const [view, setView] = useState<"mes" | "semana" | "dia">("mes");
  const [currency, setCurrency] = useState("CLP");
  // Agenda del Centro: la Administradora puede mirar la de cada terapeuta
  const [therapists, setTherapists] = useState<{ email: string; name: string; role: string }[]>([]);
  const [centerRole, setCenterRole] = useState("individual");
  const [verFinanzas, setVerFinanzas] = useState(false);
  const veDinero = centerRole !== "terapeuta" || verFinanzas;
  const [verContacto, setVerContacto] = useState(false);
  const veContacto = centerRole !== "terapeuta" || verContacto;
  // Secuencia del día: con quién más pasa el niño ese día (otras terapeutas del Centro)
  const [contexto, setContexto] = useState<{ patientId: number; time: string; therapist: string; specialty: string }[]>([]);
  const [therapistFilter, setTherapistFilter] = useState("todas");
  const { email: currentUserEmail } = useCurrentUser();

  useEffect(() => {
    fetch("/api/users/me").then((r) => r.json()).then((u) => { if (u?.currency) setCurrency(u.currency); }).catch(() => {});
    fetch("/api/center/therapists").then((r) => r.json()).then((d) => setTherapists(Array.isArray(d) ? d : [])).catch(() => {});
    fetch("/api/center").then((r) => r.json()).then((d) => { if (d?.role) setCenterRole(d.role); if (d?.permissions?.verFinanzas === true) setVerFinanzas(true); if (d?.permissions?.verContactoFamilia === true) setVerContacto(true); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!currentUserEmail) return;
    fetch(`/api/patients?createdBy=${encodeURIComponent(currentUserEmail)}`)
      .then((r) => r.json())
      .then((data) => setPatients(Array.isArray(data) ? data.map((p: { id: number; name: string; phone?: string; guardianPhone?: string; sessionValue?: number; therapistEmail?: string; extraTherapists?: string[] }) => ({ id: p.id, name: p.name, phone: p.phone, guardianPhone: p.guardianPhone, sessionValue: p.sessionValue, therapistEmail: p.therapistEmail, extraTherapists: p.extraTherapists ?? [] })) : []))
      .catch(() => {});
    fetch("/api/packages").then((r) => r.json()).then((d) => setPackages(Array.isArray(d) ? d : [])).catch(() => {});
  }, [currentUserEmail]);

  useEffect(() => {
    if (!currentUserEmail) return;
    fetch(`/api/tasks?createdBy=${encodeURIComponent(currentUserEmail)}`)
      .then((r) => r.json())
      .then((data) => setTasks(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [currentUserEmail]);

  useEffect(() => {
    if (!currentUserEmail) return;
    fetch(`/api/appointments?createdBy=${encodeURIComponent(currentUserEmail)}`)
      .then((r) => r.json())
      .then((data: { id: number; date: string; title: string; time: string; type: string; location: string; duration?: number; status?: string; patientId?: number | null; createdBy?: string; value?: number | null }[]) => {
        const list = Array.isArray(data) ? data : [];
        setLocalEvents(
          list.map((a) => {
            const [y, m, d] = a.date.split("-").map(Number);
            return { id: a.id, date: new Date(y, m - 1, d), title: a.title, time: a.time, type: a.type, location: a.location, duration: a.duration ?? 45, status: a.status ?? "agendada", patientId: a.patientId ?? null, createdBy: a.createdBy, value: a.value ?? null };
          })
        );
      })
      .catch(() => {});
  }, [currentUserEmail]);

  const esAdminCentro = centerRole === "administradora" && therapists.length > 1;
  const pacientesVisibles = esAdminCentro && newTherapist ? patients.filter((p) => p.therapistEmail === newTherapist || (p.extraTherapists ?? []).includes(newTherapist)) : patients;
  const paqueteActivo = newEvent.patientId ? packages.find((pk) => pk.patientId === newEvent.patientId && pk.status === "activo" && !pk.expired) : undefined;

  // Día de la semana de la primera cita: siempre forma parte de la serie
  const baseWeekday = newEvent.date ? new Date(`${newEvent.date}T00:00:00`).getDay() : new Date().getDay();
  const seriesCount = seriesOccurrences(newEvent.date, newEvent.time, repeatWeeks, extraSlots).length;

  const toggleSlot = (weekday: number) => {
    if (weekday === baseWeekday) return;
    setExtraSlots((prev) =>
      prev.some((s) => s.weekday === weekday)
        ? prev.filter((s) => s.weekday !== weekday)
        : [...prev, { weekday, time: newEvent.time }]
    );
  };

  // La Administradora puede mirar la agenda de una terapeuta en concreto
  // Siempre por horario, también la cita recién creada
  const byTime = (a: { date: Date; time: string }, b: { date: Date; time: string }) =>
    a.date.getTime() - b.date.getTime() || a.time.localeCompare(b.time);
  const visibleEvents = (therapistFilter === "todas"
    ? localEvents
    : localEvents.filter((e) => e.createdBy === therapistFilter)
  ).slice().sort(byTime);

  const openNewEvent = (type = "sesion") => {
    const defaultDate = selected
      ? format(selected, "yyyy-MM-dd")
      : format(new Date(), "yyyy-MM-dd");
    setNewEvent({ title: "", date: defaultDate, time: "10:00", type, location: "", duration: 45, patientId: null, value: "" });
    setNewTherapist("");
    setEventError("");
    setCustomName(false);
    setRepeatWeeks(0);
    setExtraSlots([]);
    setShowNewEvent(true);
  };

  const addEvent = async (force = false) => {
    setEventError("");
    if (!newEvent.date) { setEventError("Elige la fecha de la cita."); return; }
    if (!newEvent.title.trim()) { setEventError("Selecciona un usuario o escribe un nombre para la cita."); return; }
    const [y, m, d] = newEvent.date.split("-").map(Number);
    const eventDate = new Date(y, m - 1, d);
    setSavingEvent(true);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newEvent.title, date: newEvent.date, time: newEvent.time, type: newEvent.type, location: newEvent.location, duration: newEvent.duration, patientId: newEvent.patientId, value: paqueteActivo ? "" : newEvent.value, therapistEmail: newTherapist || undefined, repeatWeeks, slots: extraSlots, force }),
      });
      if (res.status === 409) {
        const data = await res.json();
        setSavingEvent(false);
        if (confirm(`⚠️ ${data.error}.\n\n¿Agendar de todas formas?`)) {
          await addEvent(true);
        }
        return;
      }
      if (res.ok) {
        const saved = await res.json();
        // Una serie devuelve todas las citas creadas; una cita suelta, solo la suya
        const created: { id: number; date: string; time: string }[] = saved.series ?? [saved];
        setLocalEvents((prev: CalEvent[]) => [
          ...prev,
          ...created.map((c) => {
            const [cy, cm, cd] = c.date.split("-").map(Number);
            return {
              id: c.id,
              date: new Date(cy, cm - 1, cd),
              title: newEvent.title,
              time: c.time ?? newEvent.time,
              type: newEvent.type,
              location: newEvent.location,
              duration: newEvent.duration,
              status: "agendada",
              patientId: newEvent.patientId,
            };
          }),
        ]);
        setSelected(eventDate);
        setCurrent(new Date(y, m - 1, 1));
        setNewEvent({ title: "", date: "", time: "10:00", type: "sesion", location: "", duration: 45, patientId: null, value: "" });
        setCustomName(false);
        setRepeatWeeks(0);
        setExtraSlots([]);
        setShowNewEvent(false);
      } else {

        const data = await res.json().catch(() => null);
        setEventError(data?.error || "No se pudo crear la cita. Inténtalo de nuevo.");
      }
    } catch {
      setEventError("Error de conexión. Revisa tu internet e inténtalo de nuevo.");
    }
    setSavingEvent(false);
  };

  const openEditEvent = (ev: CalEvent) => {
    setEditEventForm({
      title: ev.title,
      date: format(ev.date, "yyyy-MM-dd"),
      time: ev.time,
      type: ev.type,
      location: ev.location,
      duration: ev.duration,
      status: ev.status,
      value: ev.value !== null && ev.value !== undefined ? String(ev.value) : "",
    });
    setEditEvent(ev);
  };

  const setEventStatus = async (ev: CalEvent, status: string) => {
    if (!ev.id) return;
    const res = await fetch(`/api/appointments/${ev.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) setLocalEvents((prev) => prev.map((e) => (e.id === ev.id ? { ...e, status } : e)));
  };

  const saveEditEvent = async () => {
    if (!editEvent?.id || !editEventForm.title.trim() || !editEventForm.date) return;
    const res = await fetch(`/api/appointments/${editEvent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editEventForm),
    });
    if (res.ok) {
      const [y, m, d] = editEventForm.date.split("-").map(Number);
      const newDate = new Date(y, m - 1, d);
      setLocalEvents((prev) =>
        prev.map((e) =>
          e.id === editEvent.id
            ? { ...e, ...editEventForm, value: editEventForm.value === "" ? null : Number(editEventForm.value), date: newDate }
            : e
        )
      );
      setEditEvent(null);
    }
  };

  const deleteEvent = async (ev: CalEvent) => {
    if (!ev.id) return;
    if (!confirm("¿Eliminar esta cita?")) return;
    const res = await fetch(`/api/appointments/${ev.id}`, { method: "DELETE" });
    if (res.ok) setLocalEvents((prev) => prev.filter((e) => e.id !== ev.id));
  };

  const deleteTask = async (id: number) => {
    if (!confirm("¿Eliminar esta tarea?")) return;
    const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    if (res.ok) setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  // Navegación y título según la vista activa
  const weekDays = eachDayOfInterval({
    start: startOfWeek(current, { weekStartsOn: 1 }),
    end: endOfWeek(current, { weekStartsOn: 1 }),
  });

  const goPrev = () =>
    setCurrent(view === "mes" ? subMonths(current, 1) : view === "semana" ? subWeeks(current, 1) : subDays(current, 1));
  const goNext = () =>
    setCurrent(view === "mes" ? addMonths(current, 1) : view === "semana" ? addWeeks(current, 1) : addDays(current, 1));

  const periodLabel =
    view === "mes"
      ? format(current, "MMMM yyyy", { locale: es })
      : view === "semana"
      ? `${format(weekDays[0], "d MMM", { locale: es })} – ${format(weekDays[6], "d MMM yyyy", { locale: es })}`
      : format(current, "EEEE d 'de' MMMM", { locale: es });

  const monthStart = startOfMonth(current);
  const monthEnd = endOfMonth(current);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });

  // pad to start on Monday
  const startDay = (monthStart.getDay() + 6) % 7;
  const paddedDays = [...Array(startDay).fill(null), ...days];

  const selectedEvents = selected
    ? visibleEvents.filter((e) => isSameDay(e.date, selected))
    : [];
  const selectedKey = selected ? format(selected, "yyyy-MM-dd") : "";
  useEffect(() => {
    if (!selectedKey || centerRole === "individual") return;
    fetch(`/api/appointments/context?date=${selectedKey}`).then((r) => r.json()).then((d) => setContexto(Array.isArray(d) ? d : [])).catch(() => setContexto([]));
  }, [selectedKey, centerRole]);

  const selectedTasks = selected
    ? tasks.filter((t) => t.due && isSameDay(new Date(t.due + "T00:00:00"), selected))
    : [];


  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Toolbar */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-center gap-1 sm:gap-3">
          <button
            onClick={goPrev}
            className="w-10 h-10 flex items-center justify-center shrink-0 rounded-xl hover:bg-white border border-transparent hover:border-slate-200 hover:shadow-sm active:scale-90 transition-all"
            aria-label="Período anterior"
          >
            <ChevronLeft className="w-5 h-5 sm:w-4 sm:h-4 text-slate-600" />
          </button>
          <h2 className="text-lg font-bold text-slate-800 flex-1 sm:min-w-[200px] text-center first-letter:uppercase truncate">
            {periodLabel}
          </h2>
          <button
            onClick={goNext}
            className="w-10 h-10 flex items-center justify-center shrink-0 rounded-xl hover:bg-white border border-transparent hover:border-slate-200 hover:shadow-sm active:scale-90 transition-all"
            aria-label="Período siguiente"
          >
            <ChevronRight className="w-5 h-5 sm:w-4 sm:h-4 text-slate-600" />
          </button>
        </div>
        {centerRole === "administradora" && therapists.length > 1 && (
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 self-start">
            <Building2 className="w-4 h-4 text-violet-500 shrink-0" />
            <select
              value={therapistFilter}
              onChange={(e) => setTherapistFilter(e.target.value)}
              className="text-sm text-slate-700 bg-transparent focus:outline-none"
            >
              <option value="todas">Agenda de todo el Centro</option>
              {therapists.map((t) => (
                <option key={t.email} value={t.email}>{t.email === currentUserEmail ? `Mi agenda (${t.name})` : t.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex bg-white border border-slate-200 rounded-xl p-1 gap-1 self-start">
          {([
            { key: "mes" as const, label: "Mes" },
            { key: "semana" as const, label: "Semana" },
            { key: "dia" as const, label: "Día" },
          ]).map((v) => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition-all ${
                view === v.key ? "bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 sm:flex sm:items-center gap-2">
          <button onClick={() => openNewEvent("sesion")} className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-violet-500 to-purple-600 text-white px-2 sm:px-3 py-2.5 rounded-xl font-medium text-[13px] sm:text-sm hover:from-violet-400 hover:to-purple-500 active:scale-95 transition-all shadow-lg shadow-violet-500/30">
            <Plus className="w-4 h-4 shrink-0" /> Sesión
          </button>
          <button onClick={() => openNewEvent("evaluacion")} className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-blue-500 to-indigo-600 text-white px-2 sm:px-3 py-2.5 rounded-xl font-medium text-[13px] sm:text-sm hover:from-blue-400 hover:to-indigo-500 active:scale-95 transition-all shadow-lg shadow-blue-500/30">
            <Plus className="w-4 h-4 shrink-0" /> <span className="truncate">Evaluación</span>
          </button>
          <button onClick={() => openNewEvent("reunion")} className="flex items-center justify-center gap-1.5 bg-gradient-to-r from-emerald-500 to-teal-600 text-white px-2 sm:px-3 py-2.5 rounded-xl font-medium text-[13px] sm:text-sm hover:from-emerald-400 hover:to-teal-500 active:scale-95 transition-all shadow-lg shadow-emerald-500/30">
            <Plus className="w-4 h-4 shrink-0" /> Reunión
          </button>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendario: vista de mes, semana o día */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="lg:col-span-2"
        >
          {view !== "mes" ? (
            <TimeGrid
              days={view === "semana" ? weekDays : [current]}
              events={visibleEvents}
              onSelectSlot={(d, time) => {
                setSelected(d);
                setNewEvent({ title: "", date: format(d, "yyyy-MM-dd"), time, type: "sesion", location: "", duration: 45, patientId: null, value: "" });
                setEventError("");
                setCustomName(false);
                setRepeatWeeks(0);
                setExtraSlots([]);
                setShowNewEvent(true);
              }}
              onSelectEvent={(ev) => { setSelected(ev.date); openEditEvent(ev); }}
            />
          ) : (
          <div className="bg-white rounded-2xl border border-slate-200/60 overflow-hidden">
          {/* Day headers */}
          <div className="grid grid-cols-7 border-b border-slate-100">
            {DAYS.map((d) => (
              <div key={d} className="py-2.5 sm:py-3 text-center text-[11px] sm:text-xs font-semibold text-slate-400">
                <span className="sm:hidden">{d[0]}</span>
                <span className="hidden sm:inline">{d}</span>
              </div>
            ))}
          </div>

          {/* Days */}
          <div className="grid grid-cols-7">
            {paddedDays.map((day, i) => {
              if (!day) return <div key={`empty-${i}`} className="h-[4.5rem] sm:h-24 border-r border-b border-slate-50" />;
              const isToday = isSameDay(day, new Date());
              const isSelected = selected && isSameDay(day, selected);
              const dayEvents = visibleEvents.filter((e) => isSameDay(e.date, day));
              const dayTasks = tasks.filter((t) => t.due && isSameDay(new Date(t.due + "T00:00:00"), day));
              const inMonth = isSameMonth(day, current);

              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelected(day)}
                  className={`h-[4.5rem] sm:h-24 p-1 sm:p-2 border-r border-b border-slate-50 text-left transition-all hover:bg-violet-50/50 active:bg-violet-100/60 flex flex-col items-center sm:items-start ${
                    !inMonth ? "opacity-30" : ""
                  } ${isSelected ? "bg-violet-50 border-violet-200" : ""}`}
                >
                  <span
                    className={`text-sm font-medium w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full sm:rounded-lg shrink-0 ${
                      isToday
                        ? "bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-md shadow-violet-500/30"
                        : isSelected
                        ? "text-violet-700 font-bold"
                        : "text-slate-600"
                    }`}
                  >
                    {format(day, "d")}
                  </span>
                  {/* Móvil: puntos de color, como el calendario del teléfono */}
                  <div className="sm:hidden flex items-center justify-center gap-[3px] mt-1 h-2">
                    {dayEvents.slice(0, 3).map((ev, ei) => (
                      <span key={`d-${ei}`} className={`w-1.5 h-1.5 rounded-full ${typeDots[ev.type] ?? "bg-violet-500"}`} />
                    ))}
                    {dayEvents.length === 0 && dayTasks.length > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    )}
                  </div>

                  {/* Escritorio: detalle de cada evento */}
                  <div className="hidden sm:block mt-1 space-y-0.5 w-full">
                    {dayEvents.slice(0, 2).map((ev, ei) => (
                      <div
                        key={ei}
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded truncate border ${typeColors[ev.type]}`}
                      >
                        {ev.time} {ev.title.split(" ")[0]}
                      </div>
                    ))}
                    {dayTasks.slice(0, dayEvents.length >= 2 ? 0 : 1).map((t, ti) => (
                      <div key={ti} className={`text-[10px] font-medium px-1.5 py-0.5 rounded truncate border ${
                        t.status === "completada"
                          ? "bg-emerald-100 text-emerald-700 border-emerald-300"
                          : "bg-slate-100 text-slate-700 border-slate-300"
                      }`}>
                        ✓ {t.title.split(" ")[0]}
                      </div>
                    ))}
                    {dayEvents.length + dayTasks.length > 2 && (
                      <div className="text-[10px] text-slate-400 font-medium pl-1">
                        +{dayEvents.length + dayTasks.length - 2} más
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          </div>
          )}
        </motion.div>

        {/* Events panel */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="bg-white rounded-2xl border border-slate-200/60 p-5"
        >
          <h3 className="font-semibold text-slate-800 mb-4">
            {selected
              ? format(selected, "EEEE d 'de' MMMM", { locale: es })
              : "Selecciona un día"}
          </h3>

          {/* Legend */}
          <div className="flex flex-wrap gap-2 mb-4">
            {Object.entries(typeDots).map(([key, dot]) => (
              <span key={key} className="flex items-center gap-1.5 text-xs text-slate-500 capitalize">
                <span className={`w-2 h-2 rounded-full ${dot}`} /> {key}
              </span>
            ))}
          </div>

          {selectedEvents.length === 0 && selectedTasks.length === 0 ? (
            <div className="text-center py-10 text-slate-400">
              <Clock className="w-10 h-10 mx-auto mb-3 text-slate-200" />
              <p className="text-sm">Sin eventos este día</p>
            </div>
          ) : (
            <div className="space-y-3">
              {selectedEvents.map((ev, i) => (
                <div
                  key={i}
                  className="p-3.5 rounded-xl border border-slate-100 hover:border-violet-200 hover:bg-violet-50/40 transition-all"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${typeColors[ev.type]} capitalize`}>
                      {ev.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-slate-500 font-medium">{ev.time}</span>
                      <button onClick={() => openEditEvent(ev)} className="p-1 text-slate-400 hover:text-violet-600 hover:bg-violet-50 rounded-lg transition-all" title="Editar">
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button onClick={() => deleteEvent(ev)} className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" title="Eliminar">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-slate-700">{ev.title}</p>
                  {ev.patientId && contexto.some((c) => c.patientId === ev.patientId) && (
                    <p className="text-[11px] text-teal-700 bg-teal-50 border border-teal-100 rounded-lg px-2 py-1 mt-1.5">
                      También hoy: {contexto.filter((c) => c.patientId === ev.patientId).map((c) => `${c.time} con ${c.therapist}${c.specialty ? ` (${c.specialty})` : ""}`).join(" · ")}
                    </p>
                  )}
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${(statusBadges[ev.status] ?? statusBadges.agendada).cls}`}>
                        {(statusBadges[ev.status] ?? statusBadges.agendada).label}
                      </span>
                      <span className="shrink-0">{ev.duration} min</span>
                      {ev.location && (
                        <span className="flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0" /> <span className="truncate">{ev.location}</span>
                        </span>
                      )}
                    </div>
                    {ev.status !== "asistio" && ev.status !== "no_asistio" && ev.status !== "cancelada" && (
                      <div className="flex items-center gap-1 shrink-0">
                      {veContacto && ev.patientId && (() => {
                        const p = patients.find((x) => x.id === ev.patientId);
                        const phone = (p?.guardianPhone || p?.phone || "").replace(/[^0-9]/g, "");
                        if (!phone) return null;
                        const fecha = format(ev.date, "EEEE d 'de' MMMM", { locale: es });
                        const msg = `Hola! Te recuerdo la sesión de terapia ocupacional el ${fecha} a las ${ev.time} hrs. ¡Nos vemos!`;
                        return (
                          <a
                            href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors"
                            title="Enviar recordatorio por WhatsApp"
                          >
                            WhatsApp
                          </a>
                        );
                      })()}
                        <button onClick={() => setEventStatus(ev, "asistio")} className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors" title="Marcar como asistió">✓ Asistió</button>
                        <button onClick={() => setEventStatus(ev, "no_asistio")} className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors" title="Marcar como no asistió">✗ No</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {selectedTasks.length > 0 && (
                <>
                  <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide pt-1">Tareas</p>
                  {selectedTasks.map((t) => {
                    const done = t.status === "completada";
                    return (
                      <div key={t.id} className={`p-3.5 rounded-xl border transition-all ${
                        done
                          ? "border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50"
                          : "border-slate-100 hover:border-amber-200 hover:bg-amber-50/40"
                      }`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border ${
                            done ? "bg-emerald-100 text-emerald-700 border-emerald-300" :
                            t.priority === "alta" ? "bg-red-50 text-red-600 border-red-200" :
                            t.priority === "media" ? "bg-amber-50 text-amber-600 border-amber-200" :
                            "bg-emerald-50 text-emerald-600 border-emerald-200"
                          } capitalize`}>{done ? "completada" : t.priority}</span>
                          <div className="flex items-center gap-1">
                            <CheckSquare className={`w-3.5 h-3.5 ${done ? "text-emerald-500" : "text-slate-300"}`} />
                            <button onClick={() => deleteTask(t.id)} className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all" title="Eliminar">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <p className={`text-sm font-semibold ${
                          done ? "line-through text-slate-400" : "text-slate-700"
                        }`}>{t.title}</p>
                        <div className="flex items-center gap-2 mt-1">
                          {t.patient && <p className="text-xs text-slate-400">{t.patient}</p>}
                          {t.time && <span className="text-xs text-slate-400">{t.time}</span>}
                          {t.notify && <Bell className="w-3 h-3 text-orange-500" />}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          <button onClick={() => openNewEvent()} className="mt-4 w-full text-sm font-medium text-violet-600 hover:text-violet-700 bg-violet-50 hover:bg-violet-100 rounded-xl py-2.5 transition-colors flex items-center justify-center gap-2">
            <Plus className="w-4 h-4" /> Agregar cita
          </button>
        </motion.div>
      </div>

      {/* Edit Event Modal */}
      <Modal
        open={!!editEvent}
        onClose={() => setEditEvent(null)}
        title="Editar Cita"
        footer={
          <button onClick={saveEditEvent} disabled={!editEventForm.title.trim() || !editEventForm.date} className="w-full bg-gradient-to-r from-violet-500 to-purple-600 text-white font-semibold py-3 rounded-xl hover:from-violet-400 hover:to-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-lg shadow-violet-500/30">
            Guardar cambios
          </button>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Fecha *</label>
            <input type="date" value={editEventForm.date} onChange={(e) => setEditEventForm({ ...editEventForm, date: e.target.value })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Usuario *</label>
            {patients.length > 0 ? (
              <select value={editEventForm.title} onChange={(e) => setEditEventForm({ ...editEventForm, title: e.target.value })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value="">Seleccionar usuario...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </select>
            ) : (
              <input type="text" value={editEventForm.title} onChange={(e) => setEditEventForm({ ...editEventForm, title: e.target.value })} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Hora</label>
              <input type="time" value={editEventForm.time} onChange={(e) => setEditEventForm({ ...editEventForm, time: e.target.value })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Tipo</label>
              <select value={editEventForm.type} onChange={(e) => setEditEventForm({ ...editEventForm, type: e.target.value })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value="sesion">Sesión</option>
                <option value="evaluacion">Evaluación</option>
                <option value="reunion">Reunión</option>
                <option value="grupal">Grupal</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Duración</label>
              <select value={editEventForm.duration} onChange={(e) => setEditEventForm({ ...editEventForm, duration: Number(e.target.value) })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value={30}>30 minutos</option>
                <option value={40}>40 minutos</option>
                <option value={45}>45 minutos</option>
                <option value={60}>1 hora</option>
                <option value={90}>1 hora 30</option>
              </select>
            </div>
            {veDinero && (
              <div>
                <label className="text-sm font-semibold text-slate-700 block mb-1.5">Valor de esta sesión <span className="font-normal text-slate-400">({currency})</span></label>
                <input type="number" min={0} value={editEventForm.value} onChange={(e) => setEditEventForm({ ...editEventForm, value: e.target.value })} placeholder="Vacío = valor del usuario" className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
              </div>
            )}
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Estado</label>
              <select value={editEventForm.status} onChange={(e) => setEditEventForm({ ...editEventForm, status: e.target.value })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value="agendada">Agendada</option>
                <option value="confirmada">Confirmada</option>
                <option value="asistio">Asistió</option>
                <option value="no_asistio">No asistió</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Comentario</label>
            <textarea value={editEventForm.location} onChange={(e) => setEditEventForm({ ...editEventForm, location: e.target.value })} rows={3} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all resize-none" />
          </div>
        </div>
      </Modal>


      {/* New Event Modal */}
      <Modal
        open={showNewEvent}
        onClose={() => setShowNewEvent(false)}
        title="Nueva Cita"
        footer={
          <div className="space-y-2">
            {eventError && (
              <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{eventError}</p>
            )}
            <button onClick={() => addEvent()} disabled={savingEvent} className="w-full bg-gradient-to-r from-violet-500 to-purple-600 text-white font-semibold py-3 rounded-xl hover:from-violet-400 hover:to-purple-500 disabled:opacity-60 transition-all shadow-lg shadow-violet-500/30">
              {savingEvent ? "Creando..." : "Crear Cita"}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Fecha *</label>
            <input autoFocus type="date" value={newEvent.date} onChange={(e) => { const date = e.target.value; const wd = date ? new Date(`${date}T00:00:00`).getDay() : -1; setNewEvent({ ...newEvent, date }); setExtraSlots((prev) => prev.filter((s) => s.weekday !== wd)); }} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
          </div>
          {esAdminCentro && (
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">¿En la agenda de quién?</label>
              <select value={newTherapist} onChange={(e) => { setNewTherapist(e.target.value); setNewEvent({ ...newEvent, title: "", patientId: null, value: "" }); setCustomName(false); }} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value="">Cualquier terapeuta (según el usuario)</option>
                {therapists.map((t) => <option key={t.email} value={t.email}>{t.name}{t.email === currentUserEmail ? " (yo)" : ""}</option>)}
              </select>
              <p className="text-[11px] text-slate-400 mt-1">Al elegir un usuario, la cita queda en la agenda de su terapeuta a cargo.</p>
            </div>
          )}
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Usuario *</label>
            {patients.length > 0 && !customName ? (
              <>
                <select value={newEvent.title} onChange={(e) => {
                  if (e.target.value === "__otro__") { setCustomName(true); setNewEvent({ ...newEvent, title: "", patientId: null }); return; }
                  const p = pacientesVisibles.find((x) => x.name === e.target.value);
                  setNewEvent({ ...newEvent, title: e.target.value, patientId: p?.id ?? null, value: p?.sessionValue ? String(p.sessionValue) : "" });
                  if (esAdminCentro && p?.therapistEmail) setNewTherapist(p.therapistEmail);
                  setEventError("");
                }} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                  <option value="">Seleccionar usuario...</option>
                  {pacientesVisibles.map((p) => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                  <option value="__otro__">Otro (escribir nombre)...</option>
                </select>
              </>
            ) : (
              <>
                <input type="text" value={newEvent.title} onChange={(e) => { setNewEvent({ ...newEvent, title: e.target.value, patientId: null }); setEventError(""); }} placeholder="Nombre del usuario o motivo de la reunión" className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
                {patients.length > 0 && (
                  <button type="button" onClick={() => { setCustomName(false); setNewEvent({ ...newEvent, title: "", patientId: null }); }} className="text-xs font-semibold text-violet-600 mt-1.5">
                    Elegir de mis usuarios
                  </button>
                )}
              </>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Hora</label>
              <input type="time" value={newEvent.time} onChange={(e) => setNewEvent({ ...newEvent, time: e.target.value })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all" />
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700 block mb-1.5">Tipo</label>
              <select value={newEvent.type} onChange={(e) => setNewEvent({ ...newEvent, type: e.target.value })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
                <option value="sesion">Sesión</option>
                <option value="evaluacion">Evaluación</option>
                <option value="reunion">Reunión</option>
                <option value="grupal">Grupal</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Duración</label>
            <select value={newEvent.duration} onChange={(e) => setNewEvent({ ...newEvent, duration: Number(e.target.value) })} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
              <option value={30}>30 minutos</option>
              <option value={40}>40 minutos</option>
              <option value={45}>45 minutos</option>
              <option value={60}>1 hora</option>
              <option value={90}>1 hora 30</option>
            </select>
          </div>
          {veDinero && paqueteActivo && (
            <div className="bg-violet-50 border border-violet-100 rounded-xl px-3 py-2.5 text-xs text-violet-800">
              <strong>Se descuenta del paquete «{paqueteActivo.name}»</strong> (quedan {paqueteActivo.remaining}). No lleva valor propio: el paquete ya tiene su precio y el cobro no se duplica.
            </div>
          )}
          {veDinero && !paqueteActivo && <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">
              Valor de esta sesión <span className="font-normal text-slate-400">({currency})</span>
            </label>
            <input
              type="number"
              min={0}
              value={newEvent.value}
              onChange={(e) => setNewEvent({ ...newEvent, value: e.target.value })}
              placeholder={newEvent.patientId ? "Valor del usuario" : "Sin valor"}
              className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all"
            />
            {newEvent.value === "" ? (
              <p className="text-[11px] text-amber-600 mt-1.5">
                Sin valor propio: se cobrará el valor del usuario. Si el usuario tampoco lo tiene, esta sesión no sumará a tu facturación.
              </p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1.5">Solo para esta cita; no cambia el valor del usuario.</p>
            )}
          </div>}
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Repetir cada semana</label>
            <select value={repeatWeeks} onChange={(e) => setRepeatWeeks(Number(e.target.value))} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all bg-white">
              <option value={0}>No repetir (solo esta cita)</option>
              <option value={3}>4 semanas (1 mes)</option>
              <option value={7}>8 semanas (2 meses)</option>
              <option value={11}>12 semanas (3 meses)</option>
              <option value={23}>24 semanas (6 meses)</option>
            </select>
            {repeatWeeks > 0 && (
              <div className="mt-3 bg-violet-50/60 border border-violet-100 rounded-xl p-3">
                <p className="text-xs font-semibold text-slate-700 mb-2">Días de la semana</p>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => {
                    const isBase = d.value === baseWeekday;
                    const slot = extraSlots.find((s) => s.weekday === d.value);
                    const on = isBase || !!slot;
                    return (
                      <button
                        key={d.value}
                        type="button"
                        disabled={isBase}
                        onClick={() => toggleSlot(d.value)}
                        title={isBase ? "Día de la primera cita" : undefined}
                        className={`w-9 h-9 rounded-lg text-xs font-bold transition-all ${
                          on ? "bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-sm" : "bg-white border border-slate-200 text-slate-500 hover:border-violet-300"
                        } ${isBase ? "cursor-default" : ""}`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
                {extraSlots.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {extraSlots
                      .slice()
                      .sort((a, b) => a.weekday - b.weekday)
                      .map((s) => (
                        <div key={s.weekday} className="flex items-center gap-2">
                          <span className="text-xs font-medium text-slate-600 w-20 shrink-0">{WEEKDAYS.find((d) => d.value === s.weekday)?.label}</span>
                          <input
                            type="time"
                            value={s.time}
                            onChange={(e) => setExtraSlots((prev) => prev.map((x) => (x.weekday === s.weekday ? { ...x, time: e.target.value } : x)))}
                            className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 bg-white"
                          />
                        </div>
                      ))}
                  </div>
                )}
                <p className="text-[11px] text-violet-700 mt-2.5">
                  Se crearán {seriesCount} citas en {repeatWeeks + 1} semanas
                  {extraSlots.length > 0 ? ", combinando los días y horas elegidos." : `, todos los ${WEEKDAYS.find((d) => d.value === baseWeekday)?.label.toLowerCase()} a las ${newEvent.time}.`}
                </p>
              </div>
            )}
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700 block mb-1.5">Comentario</label>
            <textarea value={newEvent.location} onChange={(e) => setNewEvent({ ...newEvent, location: e.target.value })} rows={3} className="w-full border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all resize-none" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
