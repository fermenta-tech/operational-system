import { redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { CommissioningStagesScreen } from "@/components/commissioning/CommissioningStagesScreen";
import { listCommissioningStages } from "@/lib/commissioning/repository";
import { getSession } from "@/lib/auth/session";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

export default async function ComisionamientoPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const brandInfo = await readPublicBrand();
  const stages = await listCommissioningStages();

  return (
    <Desk
      session={session}
      brandInfo={brandInfo}
      title="Comisionamiento"
      lede="Etapas, tablas configurables y seguimiento de actividades antes del arranque."
    >
      <CommissioningStagesScreen isAdmin={session.role === "admin"} initialStages={stages} />
    </Desk>
  );
}