import { redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { EquipmentScreen } from "@/components/equipment/EquipmentScreen";
import { getSession } from "@/lib/auth/session";
import {
  listEquipmentItems,
  listEquipmentSystems,
  listFieldDefs,
} from "@/lib/equipment/repository";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

export default async function EquiposPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const brandInfo = await readPublicBrand();
  const [items, systems, fieldDefs] = await Promise.all([
    listEquipmentItems(),
    listEquipmentSystems(),
    listFieldDefs(false),
  ]);

  return (
    <Desk
      session={session}
      brandInfo={brandInfo}
      title="Equipos"
      lede="Registro modular: campos básicos obligatorios y atributos extra que define el administrador."
    >
      <EquipmentScreen
        isAdmin={session.role === "admin"}
        initialItems={items}
        initialSystems={systems}
        initialFieldDefs={fieldDefs}
      />
    </Desk>
  );
}