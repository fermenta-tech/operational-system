import Link from "next/link";
import { redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { getSession } from "@/lib/auth/session";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

export default async function AntesDelArranquePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const brandInfo = await readPublicBrand();

  return (
    <Desk
      session={session}
      brandInfo={brandInfo}
      title="Antes del arranque"
      lede="Permisos, bloqueos y condiciones previas al puesto en marcha."
    >
      <div className="desk-grid">
        <Link className="desk-card" href="/manuals">
          <strong>Manuales de arranque</strong>
          <span>Consulta los manuales publicados con procedimientos y cuestionarios por sección.</span>
        </Link>
      </div>
    </Desk>
  );
}