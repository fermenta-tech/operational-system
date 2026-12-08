import Link from "next/link";
import { redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { getSession } from "@/lib/auth/session";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

const WORKSPACE_MODULES = [
  {
    href: "/operacion",
    title: "Operación",
    text: "Equipos de planta, inventario y consulta por sistema.",
  },
  {
    href: "/operacion/comisionamiento",
    title: "Comisionamiento",
    text: "Etapas MC y precomisionamiento con actividades, estados y avance.",
  },
  {
    href: "/manuals",
    title: "Manuales",
    text: "Trabaja borradores, publica e invita operadores (admin) o consulta publicados.",
  },
];

const ADMIN_MODULES = [
  {
    href: "/marca",
    title: "Marca",
    text: "Sube el logotipo y el nombre de la empresa. Se ven en todos los manuales.",
  },
  {
    href: "/usuarios",
    title: "Usuarios",
    text: "Crea cuentas, cambia contraseñas y elige administrador u operador.",
  },
];

export default async function HomePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const brandInfo = await readPublicBrand();
  const modules =
    session.role === "admin"
      ? [...WORKSPACE_MODULES.filter((m) => m.href !== "/manuals"), ...ADMIN_MODULES]
      : WORKSPACE_MODULES.map((m) =>
          m.href === "/manuals"
            ? { ...m, text: "Manuales publicados a los que te invitaron." }
            : m,
        );

  return (
    <Desk
      session={session}
      brandInfo={brandInfo}
      title={session.role === "admin" ? "Módulos" : "Tu espacio"}
      lede={
        session.role === "admin"
          ? "Elige un módulo para continuar."
          : "Como operador ves los manuales publicados y nada más."
      }
    >
      <div className="desk-grid">
        {modules.map((item) => (
          <Link key={item.href} className="desk-card" href={item.href}>
            <strong>{item.title}</strong>
            <span>{item.text}</span>
          </Link>
        ))}
      </div>
    </Desk>
  );
}
