import { redirect } from "next/navigation";
import { ViewerManualFrame } from "@/components/ViewerManualFrame";
import { getSession } from "@/lib/auth/session";
import { getPublication } from "@/lib/workspace/store";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export default async function ViewManualPage({ params }: Props) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const publication = await getPublication(id);
  const invited = publication.status === "published" && publication.inviteeIds.includes(session.id);
  if (session.role === "operator" && !invited) redirect("/manuals");

  const edit = session.role === "admin";

  return <ViewerManualFrame manualId={id} edit={edit} />;
}
