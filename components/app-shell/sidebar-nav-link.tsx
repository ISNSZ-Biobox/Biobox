"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { SidebarMenuButton } from "@/components/ui/sidebar";

const noopSubscribe = () => () => {};

/** `/molecules` and `/molecules/` must compare equal (`trailingSlash: true`). */
function normalize(path: string) {
  return path.replace(/\/+$/, "") || "/";
}

type SidebarNavLinkProps = {
  href: string;
  label: string;
  /** Count shown at the trailing edge of the row. */
  badge?: number;
  size?: "sm" | "default" | "lg";
  /** Leading icon. */
  children: ReactNode;
  /** Extra trailing content, e.g. a progress bar. */
  trailing?: ReactNode;
};

/**
 * Sidebar row that knows whether its route is the current one.
 * Lives in its own client component so `AppSidebar` can stay a server component
 * and read content from the filesystem at build time.
 */
export function SidebarNavLink({
  href,
  label,
  badge,
  size,
  children,
  trailing,
}: SidebarNavLinkProps) {
  const pathname = usePathname();
  // Query-filtered rows (`/molecules/?category=…`) differ only by search params,
  // which are unavailable during prerender — read them once on the client.
  const search = useSyncExternalStore(
    noopSubscribe,
    () => window.location.search,
    () => "",
  );

  const [path, query] = href.split("?");
  const here = normalize(pathname);
  const target = normalize(path);
  const onPath =
    target === "/" ? here === "/" : here === target || here.startsWith(`${target}/`);
  const isActive = query ? onPath && search.includes(`?${query}`) : onPath;

  return (
    <SidebarMenuButton asChild isActive={isActive} size={size} tooltip={label}>
      <Link href={href}>
        {children}
        <span className="truncate">{label}</span>
        {trailing}
        {badge === undefined ? null : (
          <span className="tabular ml-auto text-xs text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
            {badge}
          </span>
        )}
      </Link>
    </SidebarMenuButton>
  );
}
