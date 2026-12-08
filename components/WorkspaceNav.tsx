"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/workspace/types";

type Props = {
  role: Role;
};

const LINKS = [
  { href: "/operacion", label: "Operación", prefix: "/operacion" },
  { href: "/operacion/comisionamiento", label: "Comisionamiento", prefix: "/operacion/comisionamiento" },
  { href: "/manuals", label: "Manuales", prefix: "/manuals" },
] as const;

export function WorkspaceNav({ role }: Props) {
  const pathname = usePathname();
  return (
    <nav className="workspace-nav" aria-label="Secciones">
      {LINKS.map((link) => {
        const on = pathname === link.href || pathname.startsWith(`${link.prefix}/`);
        return (
          <Link key={link.href} href={link.href} className={on ? "on" : undefined}>
            {link.label}
          </Link>
        );
      })}
      {role === "admin" ? (
        <Link href="/" className={pathname === "/" ? "on" : undefined}>
          Administración
        </Link>
      ) : null}
    </nav>
  );
}