"use client";

import { motion } from "framer-motion";
import { useState, useRef, useEffect, useCallback } from "react";
import { Upload, Search, FileText, File, Image, Archive, Download, Trash2, Eye, FolderOpen, Loader2, Tag } from "lucide-react";
import { useCurrentUser } from "@/lib/useCurrentUser";

const categories = ["Todas", "Sin categoría", "Evaluaciones", "Protocolos", "Guías", "Actividades", "Formularios", "Factura / Boleta", "Historia clínica externa", "Consentimientos"];
const UPLOAD_CATEGORIES = ["Sin categoría", "Evaluaciones", "Protocolos", "Guías", "Actividades", "Formularios", "Factura / Boleta", "Historia clínica externa", "Consentimientos"];

interface Doc {
  id: number;
  name: string;
  category: string;
  patientId: number | null;
  size: string;
  createdAt: string;
  type: string;
  url: string;
  specialties: string[];
  createdBy: string;
}

const fileIcons: Record<string, { icon: typeof FileText; color: string; bg: string }> = {
  pdf: { icon: FileText, color: "text-red-500", bg: "bg-red-50" },
  doc: { icon: File, color: "text-blue-500", bg: "bg-blue-50" },
  excel: { icon: Archive, color: "text-emerald-500", bg: "bg-emerald-50" },
  img: { icon: Image, color: "text-amber-500", bg: "bg-amber-50" },
  file: { icon: File, color: "text-slate-500", bg: "bg-slate-100" },
};

export default function BibliotecaPage() {
  const [category, setCategory] = useState("Todas");
  const [patientFilter, setPatientFilter] = useState("");
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [documents, setDocuments] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadCategory, setUploadCategory] = useState("Sin categoría");
  const [uploadPatientId, setUploadPatientId] = useState("");
  const [patients, setPatients] = useState<{ id: number; name: string }[]>([]);
  // En un Centro, la Administradora comparte documentos por especialidad
  const [centerRole, setCenterRole] = useState("individual");
  const [catalogo, setCatalogo] = useState<string[]>([]);
  const [uploadSpecialties, setUploadSpecialties] = useState<string[]>([]);
  const [espFilter, setEspFilter] = useState("");
  const esAdminCentro = centerRole === "administradora" && catalogo.length > 0;
  // La Administradora parte viendo lo suyo; puede abrir todo el Centro o una terapeuta
  const { email: currentUserEmail } = useCurrentUser();
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [therapists, setTherapists] = useState<{ email: string; name: string }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch("/api/documents");
      if (res.ok) setDocuments(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDocuments(); }, [fetchDocuments]);

  useEffect(() => {
    fetch("/api/center").then((r) => r.json()).then((d) => {
      if (d?.role) setCenterRole(d.role);
      if (Array.isArray(d?.center?.specialties)) setCatalogo(d.center.specialties);
      if (d?.role === "administradora") {
        setOwnerFilter("mine");
        fetch("/api/center/therapists").then((r) => r.json()).then((t) => setTherapists(Array.isArray(t) ? t : [])).catch(() => {});
      }
    }).catch(() => {});
    fetch("/api/patients")
      .then((r) => r.json())
      .then((d) => setPatients(Array.isArray(d) ? d.map((p: { id: number; name: string }) => ({ id: p.id, name: p.name })) : []))
      .catch(() => {});
  }, []);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("category", uploadCategory);
        if (uploadPatientId) fd.append("patientId", uploadPatientId);
        if (uploadSpecialties.length) fd.append("specialties", uploadSpecialties.join(","));
        await fetch("/api/documents", { method: "POST", body: fd });
      }
      await fetchDocuments();
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  };

  const patchDoc = async (id: number, changes: { category?: string; patientId?: number | null; specialties?: string[] }) => {
    const prev = documents;
    setDocuments((docs) => docs.map((d) => (d.id === id ? { ...d, ...changes } : d)));
    const res = await fetch(`/api/documents/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    });
    if (!res.ok) setDocuments(prev);
  };

  const deleteDoc = async (id: number) => {
    await fetch(`/api/documents/${id}`, { method: "DELETE" });
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  };

  const getSignedUrl = async (doc: Doc): Promise<string | null> => {
    try {
      const res = await fetch(`/api/documents/${doc.id}`);
      if (!res.ok) return null;
      const { url } = await res.json();
      return url;
    } catch {
      return null;
    }
  };

  const viewDoc = async (doc: Doc) => {
    const url = await getSignedUrl(doc);
    if (url) window.open(url, "_blank");
  };

  const downloadDoc = async (doc: Doc) => {
    const url = await getSignedUrl(doc);
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name;
    a.click();
  };

  const filtered = documents.filter((d) => {
    const matchCat = category === "Todas" || d.category === category;
    const matchSearch = d.name.toLowerCase().includes(search.toLowerCase());
    const matchPatient =
      patientFilter === "" ||
      (patientFilter === "sin" ? d.patientId === null : d.patientId === Number(patientFilter));
    const matchEsp = espFilter === "" || (d.specialties ?? []).includes(espFilter);
    const matchOwner = ownerFilter === "all" || (ownerFilter === "mine" ? d.createdBy === currentUserEmail : d.createdBy === ownerFilter);
    return matchCat && matchSearch && matchPatient && matchEsp && matchOwner;
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />

      {/* Cómo se guardarán los archivos que subas ahora */}
      <div className="bg-white border border-slate-200/60 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <p className="text-sm font-semibold text-slate-700">Al subir archivos</p>
          <p className="text-xs text-slate-400 mt-0.5">Se aplica a los archivos que subas ahora. Puedes cambiarlo después en cada documento.</p>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-500 block mb-1.5">Categoría</label>
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all"
          >
            {UPLOAD_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs font-semibold text-slate-500 block mb-1.5">Usuario asociado</label>
          <select
            value={uploadPatientId}
            onChange={(e) => setUploadPatientId(e.target.value)}
            className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all"
          >
            <option value="">Sin usuario (material general)</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        {esAdminCentro && (
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-slate-500 block mb-1.5">Compartir con las terapeutas de estas especialidades</label>
            <div className="flex flex-wrap gap-1.5">
              {catalogo.map((t) => {
                const on = uploadSpecialties.includes(t);
                return (
                  <button key={t} type="button" onClick={() => setUploadSpecialties(on ? uploadSpecialties.filter((x) => x !== t) : [...uploadSpecialties, t])}
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition-colors ${on ? "bg-teal-600 border-teal-600 text-white" : "bg-white border-slate-200 text-slate-600 hover:border-teal-300"}`}>
                    {t}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5">Solo aplica a material general (sin usuario). Las terapeutas con esa etiqueta lo verán en su Biblioteca.</p>
          </div>
        )}
      </div>

      {/* Header toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar documentos..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all"
          />
        </div>
        {centerRole === "administradora" && (
          <select value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className="w-full sm:w-48 border border-violet-200 rounded-xl px-3 py-2.5 text-sm text-violet-700 font-semibold bg-violet-50 focus:outline-none focus:ring-2 focus:ring-violet-500/30 transition-all">
            <option value="mine">Mis documentos</option>
            <option value="all">Todo el Centro</option>
            {therapists.filter((t) => t.email !== currentUserEmail).map((t) => <option key={t.email} value={t.email}>De {t.name}</option>)}
          </select>
        )}
        {catalogo.length > 0 && (
          <select value={espFilter} onChange={(e) => setEspFilter(e.target.value)} className="w-full sm:w-48 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all">
            <option value="">Todas las especialidades</option>
            {catalogo.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
        <select
          value={patientFilter}
          onChange={(e) => setPatientFilter(e.target.value)}
          className="w-full sm:w-52 border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/30 focus:border-violet-400 transition-all"
        >
          <option value="">Todos los usuarios</option>
          <option value="sin">Sin usuario asociado</option>
          {patients.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-2 bg-gradient-to-r from-violet-500 to-purple-600 text-white px-4 py-2.5 rounded-xl font-medium text-sm hover:from-violet-400 hover:to-purple-500 transition-all shadow-lg shadow-violet-500/30 shrink-0 disabled:opacity-60"
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {uploading ? "Subiendo..." : "Subir Documento"}
        </button>
      </div>

      {/* Drop zone */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        onDragOver={handleDragOver}
        onDragLeave={(e) => { e.preventDefault(); setDragging(false); }}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all cursor-pointer ${
          dragging
            ? "border-violet-400 bg-violet-50"
            : "border-slate-200 hover:border-violet-300 hover:bg-violet-50/30"
        }`}
      >
        <div className="w-14 h-14 bg-violet-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <Upload className="w-7 h-7 text-violet-500" />
        </div>
        <p className="font-semibold text-slate-700">Arrastra archivos aquí</p>
        <p className="text-sm text-slate-400 mt-1">o haz clic para seleccionar · PDF, Word, Excel, Imágenes</p>
        <p className="text-xs text-slate-400 mt-2">Tamaño máximo: 20MB por archivo</p>
      </motion.div>

      {/* Category filters */}
      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              category === cat
                ? "bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-md shadow-violet-500/25"
                : "bg-white border border-slate-200 text-slate-600 hover:border-violet-300 hover:text-violet-700"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Documents grid */}
      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-violet-400" />
        </div>
      ) : filtered.length === 0 ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center py-20"
        >
          <FolderOpen className="w-16 h-16 mx-auto text-slate-200 mb-4" />
          <p className="font-semibold text-slate-500">No hay documentos</p>
          <p className="text-sm text-slate-400 mt-1">Sube tu primer documento para comenzar</p>
        </motion.div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filtered.map((doc, i) => {
            const fIcon = fileIcons[doc.type] || fileIcons.pdf;
            return (
              <motion.div
                key={doc.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-white rounded-2xl border border-slate-200/60 p-4 hover:border-violet-200 hover:shadow-lg hover:shadow-violet-500/5 transition-all group"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-12 h-12 ${fIcon.bg} rounded-xl flex items-center justify-center shrink-0`}>
                    <fIcon.icon className={`w-6 h-6 ${fIcon.color}`} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-700 truncate">{doc.name}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{doc.size} · {new Date(doc.createdAt).toLocaleDateString("es-CL", { day: "2-digit", month: "short", year: "numeric" })}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <select
                        value={doc.category}
                        onChange={(e) => patchDoc(doc.id, { category: e.target.value })}
                        onClick={(e) => e.stopPropagation()}
                        className="text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200 px-2 py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/30 cursor-pointer max-w-full"
                        title="Cambiar categoría"
                      >
                        {UPLOAD_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        value={doc.patientId ?? ""}
                        onChange={(e) => patchDoc(doc.id, { patientId: e.target.value ? Number(e.target.value) : null })}
                        onClick={(e) => e.stopPropagation()}
                        className={`text-[11px] font-medium border px-2 py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500/30 cursor-pointer max-w-full ${
                          doc.patientId ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-slate-100 text-slate-500 border-slate-200"
                        }`}
                        title="Asociar a un usuario"
                      >
                        <option value="">Sin usuario</option>
                        {patients.map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>
                    {(esAdminCentro || (doc.specialties ?? []).length > 0) && (
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        <Tag className="w-3 h-3 text-teal-500" />
                        {(esAdminCentro ? catalogo : doc.specialties ?? []).map((t) => {
                          const on = (doc.specialties ?? []).includes(t);
                          return esAdminCentro ? (
                            <button key={t} onClick={() => patchDoc(doc.id, { specialties: on ? doc.specialties.filter((x) => x !== t) : [...(doc.specialties ?? []), t] })}
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md border transition-colors ${on ? "bg-teal-600 border-teal-600 text-white" : "bg-white border-slate-200 text-slate-400 hover:border-teal-300"}`} title={on ? "Dejar de compartir con esta especialidad" : "Compartir con esta especialidad"}>
                              {t}
                            </button>
                          ) : (
                            <span key={t} className="text-[10px] font-semibold text-teal-700 bg-teal-50 border border-teal-100 px-1.5 py-0.5 rounded-md">{t}</span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex gap-2 mt-4 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all">
                  <button
                    onClick={() => viewDoc(doc)}
                    className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-violet-600 bg-slate-100 hover:bg-violet-50 rounded-xl py-2 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" /> Ver
                  </button>
                  <button
                    onClick={() => downloadDoc(doc)}
                    className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 hover:text-violet-600 bg-slate-100 hover:bg-violet-50 rounded-xl py-2 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" /> Descargar
                  </button>
                  <button
                    onClick={() => deleteDoc(doc.id)}
                    className="flex items-center justify-center text-xs font-medium text-slate-400 hover:text-red-500 bg-slate-100 hover:bg-red-50 rounded-xl px-3 py-2 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
