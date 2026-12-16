import { prisma } from "@/lib/db";
import { getSessionInfo } from "@/lib/apiAuth";

/**
 * Permisos que la Administradora puede encender o apagar para cada terapeuta.
 * Lo que no está aquí no se negocia: una terapeuta siempre ve y edita a sus
 * propios pacientes, y nunca ve la agenda del Centro completo.
 */
export interface CenterPermissions {
  verTodosPacientes: boolean;
  crearPacientes: boolean;
  enviarInformes: boolean;
  descargarDatos: boolean;
  crearPlantillas: boolean;
  /// Ver valores, pagos y deudas de SUS pacientes (nunca los del Centro)
  verFinanzas: boolean;
  /// Ver teléfono y correo de la familia (datos de contacto)
  verContactoFamilia: boolean;
}

export const DEFAULT_PERMISSIONS: CenterPermissions = {
  verTodosPacientes: false,
  crearPacientes: true,
  enviarInformes: false,
  descargarDatos: false,
  crearPlantillas: false,
  verFinanzas: false,
  verContactoFamilia: false,
};

export const PERMISSION_LABELS: Record<keyof CenterPermissions, string> = {
  verTodosPacientes: "Ver todos los pacientes del Centro",
  crearPacientes: "Crear pacientes nuevos",
  enviarInformes: "Enviar informes a las familias",
  descargarDatos: "Descargar información de sus pacientes",
  crearPlantillas: "Crear sus propias plantillas",
  verFinanzas: "Ver la información financiera de sus pacientes (valores, pagos y deudas)",
  verContactoFamilia: "Ver el teléfono y el correo de la familia",
};

/** Perfiles de permisos listos para aplicar de un clic */
export const PERMISSION_PRESETS: { key: string; label: string; description: string; permissions: CenterPermissions }[] = [
  {
    key: "practica",
    label: "Terapeuta en práctica",
    description: "Atiende a sus pacientes, sin tocar pagos ni informes a familias",
    permissions: { verTodosPacientes: false, crearPacientes: false, enviarInformes: false, descargarDatos: false, crearPlantillas: false, verFinanzas: false, verContactoFamilia: false },
  },
  {
    key: "estandar",
    label: "Terapeuta",
    description: "Crea sus pacientes y trabaja de forma autónoma",
    permissions: { verTodosPacientes: false, crearPacientes: true, enviarInformes: true, descargarDatos: true, crearPlantillas: false, verFinanzas: false, verContactoFamilia: false },
  },
  {
    key: "experiencia",
    label: "Terapeuta con experiencia",
    description: "Ve todo el Centro y maneja cobros y plantillas",
    permissions: { verTodosPacientes: true, crearPacientes: true, enviarInformes: true, descargarDatos: true, crearPlantillas: true, verFinanzas: true, verContactoFamilia: true },
  },
];

export function parsePermissions(raw: unknown): CenterPermissions {
  const value = (raw ?? {}) as Record<string, unknown>;
  const out = { ...DEFAULT_PERMISSIONS };
  for (const key of Object.keys(DEFAULT_PERMISSIONS) as (keyof CenterPermissions)[]) {
    if (typeof value[key] === "boolean") out[key] = value[key] as boolean;
  }
  return out;
}

export type CenterRole = "individual" | "administradora" | "terapeuta";

export interface Scope {
  email: string;
  name: string;
  role: CenterRole;
  centerId: string | null;
  centerName: string;
  /** Correo de la Administradora: en un Centro el plan y los créditos son suyos */
  adminEmail: string;
  permissions: CenterPermissions;
  isAdmin: boolean;
  /** Cuenta del equipo TOdo: no pasa por facturación */
  platformAdmin: boolean;
}

/** La Administradora puede todo dentro de su Centro */
const ADMIN_PERMISSIONS: CenterPermissions = {
  verTodosPacientes: true,
  crearPacientes: true,
  enviarInformes: true,
  descargarDatos: true,
  crearPlantillas: true,
  verFinanzas: true,
  verContactoFamilia: true,
};

/**
 * Quién es quien hace la petición y qué puede ver. Una cuenta sin Centro
 * (la gran mayoría hoy) queda como "individual" y se comporta igual que
 * siempre: ve lo suyo y nada más.
 */
export async function getScope(): Promise<Scope | null> {
  const session = await getSessionInfo();
  if (!session) return null;

  const membership = await prisma.centerMember.findFirst({
    where: { userEmail: session.email, active: true, joinedAt: { not: null } },
    include: { center: { select: { id: true, name: true, adminEmail: true } } },
  });

  if (!membership) {
    return {
      email: session.email,
      name: session.name,
      role: "individual",
      centerId: null,
      centerName: "",
      adminEmail: session.email,
      permissions: ADMIN_PERMISSIONS,
      isAdmin: false,
      platformAdmin: session.role === "admin",
    };
  }

  const isAdmin = membership.role === "administradora";
  return {
    email: session.email,
    name: session.name,
    role: isAdmin ? "administradora" : "terapeuta",
    centerId: membership.centerId,
    centerName: membership.center.name,
    adminEmail: membership.center.adminEmail,
    permissions: isAdmin ? ADMIN_PERMISSIONS : parsePermissions(membership.permissions),
    isAdmin,
    platformAdmin: session.role === "admin",
  };
}

/**
 * Filtro para los pacientes que esta persona puede ver.
 * - Individual: los suyos.
 * - Administradora: todos los del Centro.
 * - Terapeuta: los que tiene a cargo, salvo que se le permita ver todos.
 */
export function patientScope(scope: Scope) {
  if (!scope.centerId) return { createdBy: scope.email };
  if (scope.isAdmin || scope.permissions.verTodosPacientes) return { centerId: scope.centerId };
  return {
    centerId: scope.centerId,
    OR: [{ therapistEmail: scope.email }, { extraTherapists: { has: scope.email } }, { createdBy: scope.email }],
  };
}

/**
 * Pacientes de los que una terapeuta puede ver dinero: solo los suyos
 * (a cargo o adicional), aunque tenga permiso de ver todos los pacientes.
 */
export function ownPatientsScope(scope: Scope) {
  if (!scope.centerId) return { createdBy: scope.email };
  if (scope.isAdmin) return { centerId: scope.centerId };
  return {
    centerId: scope.centerId,
    OR: [{ therapistEmail: scope.email }, { extraTherapists: { has: scope.email } }, { createdBy: scope.email }],
  };
}

/**
 * Filtro para la agenda. Una terapeuta ve solo su propia agenda, aunque
 * pueda ver los pacientes de otras: así lo pide el documento del Centro.
 */
export function agendaScope(scope: Scope) {
  if (!scope.centerId) return { createdBy: scope.email };
  if (scope.isAdmin) return { centerId: scope.centerId };
  return { centerId: scope.centerId, createdBy: scope.email };
}

/** Filtro para lo que es del Centro pero cada quien maneja lo suyo */
export function ownScope(scope: Scope) {
  if (!scope.centerId) return { createdBy: scope.email };
  if (scope.isAdmin) return { centerId: scope.centerId };
  return { centerId: scope.centerId, createdBy: scope.email };
}

/**
 * Lo que es de todo el Centro (políticas, consentimientos): la
 * Administradora y cada terapeuta ven lo mismo.
 */
export function centerScope(scope: Scope) {
  return scope.centerId ? { centerId: scope.centerId } : { createdBy: scope.email };
}

/**
 * Tareas: la Administradora ve las del Centro; cada terapeuta ve las
 * suyas y las que le asignaron.
 */
export function taskScope(scope: Scope) {
  if (!scope.centerId) return { createdBy: scope.email };
  if (scope.isAdmin) return { centerId: scope.centerId };
  return {
    centerId: scope.centerId,
    OR: [{ assignedTo: scope.email }, { AND: [{ createdBy: scope.email }, { assignedTo: "" }] }],
  };
}

/** Campos que hay que grabar al crear algo, para que quede en el Centro */
export function ownerFields(scope: Scope) {
  return { createdBy: scope.email, ...(scope.centerId ? { centerId: scope.centerId } : {}) };
}

/** Cupos del Centro: cuántos hay y cuántos se están usando */
export async function seatUsage(centerId: string) {
  const [center, used] = await Promise.all([
    prisma.center.findUnique({ where: { id: centerId }, select: { seats: true, extraSeats: true } }),
    prisma.centerMember.count({ where: { centerId, active: true, role: "terapeuta" } }),
  ]);
  const total = (center?.seats ?? 0) + (center?.extraSeats ?? 0);
  return { total, used, free: Math.max(0, total - used) };
}

/**
 * ¿Esta cuenta puede tener un Centro? Solo los planes Centro. Una cuenta
 * Profesional o Esencial trabaja sola, por mucho que sea de cortesía.
 */
export async function canOwnCenter(email: string): Promise<{ ok: boolean; plan: string; tierCode: string }> {
  const sub = await prisma.subscription.findUnique({ where: { userEmail: email }, select: { tierCode: true } });
  if (!sub) return { ok: false, plan: "", tierCode: "" };
  const tier = await prisma.planTier.findUnique({ where: { code: sub.tierCode }, select: { plan: true } });
  const plan = tier?.plan ?? "";
  return { ok: plan.toLowerCase() === "centro", plan, tierCode: sub.tierCode };
}

/** Tope duro: un Centro no pasa de 12 terapeutas sin que TOdo lo autorice */
export const MAX_THERAPISTS = 12;

/** ¿Puede esta persona abrir la ficha de este paciente? */
export function canAccessPatient(
  scope: Scope,
  patient: { createdBy: string; centerId: string | null; therapistEmail: string; extraTherapists?: string[] }
): boolean {
  if (!scope.centerId) return patient.createdBy === scope.email && patient.centerId === null;
  if (patient.centerId !== scope.centerId) return false;
  if (scope.isAdmin || scope.permissions.verTodosPacientes) return true;
  return patient.therapistEmail === scope.email || patient.createdBy === scope.email || (patient.extraTherapists ?? []).includes(scope.email);
}

/**
 * Carga un paciente comprobando el alcance. Devuelve el paciente, o el
 * error que corresponde servir.
 */
export async function loadPatient(scope: Scope, patientId: number) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId } });
  if (!patient) return { patient: null, status: 404 as const };
  if (!canAccessPatient(scope, patient)) return { patient: null, status: 403 as const };
  return { patient, status: 200 as const };
}

/**
 * De quién es el plan y los créditos. En un Centro, del Centro: la bolsa
 * es común y la paga la Administradora.
 */
export function billingEmail(scope: Scope): string {
  return scope.centerId ? scope.adminEmail : scope.email;
}

/**
 * El dinero del Centro lo maneja solo la Administradora: marcar pagos,
 * valores de sesión y paquetes. Una cuenta individual se maneja sola.
 */
/** ¿Puede ver dinero? Cuenta individual y Administradora siempre; una terapeuta solo con el permiso */
export function canSeeMoney(scope: Scope): boolean {
  return !scope.centerId || scope.isAdmin || scope.permissions.verFinanzas === true;
}

/** ¿Puede ver teléfono y correo de la familia? La terapeuta solo con el permiso */
export function canSeeContact(scope: Scope): boolean {
  return !scope.centerId || scope.isAdmin || scope.permissions.verContactoFamilia === true;
}

export function canManageMoney(scope: Scope): boolean {
  return !scope.centerId || scope.isAdmin;
}

/** ¿Tiene este permiso? La Administradora y las cuentas individuales, siempre */
export function can(scope: Scope, permission: keyof CenterPermissions): boolean {
  return scope.permissions[permission] === true;
}
