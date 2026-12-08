import Link from "next/link";
import { redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { getSession } from "@/lib/auth/session";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

export default async function OperacionPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const brandInfo = await readPublicBrand();

  return (
    <Desk
      session={session}
      brandInfo={brandInfo}
      title="Operación"
      lede="Módulos para el día a día en planta."
    >
      <div className="desk-grid">
        <Link className="desk-card" href="/operacion/equipos">
          <strong>Equipos</strong>
          <span>Inventario con código, categoría, sistema y datos técnicos configurables.</span>
        </Link>
        <Link className="desk-card" href="/operacion/comisionamiento">
          <strong>Comisionamiento</strong>
          <span>Mechanical completion, precomisionamiento y actividades con tablas dinámicas.</span>
        </Link>
      </div>
    </Desk>
  );
}