import { notFound, redirect } from "next/navigation";
import { Desk } from "@/components/Desk";
import { CommissioningStageScreen } from "@/components/commissioning/CommissioningStageScreen";
import { getCommissioningStageBundle } from "@/lib/commissioning/repository";
import { getSession } from "@/lib/auth/session";
import { readPublicBrand } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ stageId: string }> };

export default async function ComisionamientoStagePage({ params }: Props) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { stageId } = await params;
  const bundle = await getCommissioningStageBundle(stageId);
  if (!bundle) notFound();
  const brandInfo = await readPublicBrand();

  return (
    <Desk session={session} brandInfo={brandInfo} title={bundle.stage.name} lede={bundle.stage.summary || undefined}>
      <CommissioningStageScreen isAdmin={session.role === "admin"} initialBundle={bundle} />
    </Desk>
  );
}