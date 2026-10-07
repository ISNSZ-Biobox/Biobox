import Link from "next/link";
import {
  Atom,
  Bookmark,
  BookOpen,
  BookText,
  ChevronDown,
  CircleHelp,
  FlaskConical,
  Layers,
  LayoutDashboard,
  Leaf,
  Library,
  Mail,
  NotebookPen,
  Shapes,
  Sparkles,
} from "lucide-react";
import { BrandLogo, BrandMark, SITE_NAME } from "@/components/app-shell/brand";
import { SidebarNavLink } from "@/components/app-shell/sidebar-nav-link";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { getNavItems, getWorksheets } from "@/lib/content/load";

/**
 * Sidebar order follows the Biobox menu: Library → Review → Units → Resources/Support.
 * Units and molecule types come from `content/taxonomy.ts`; units without entries are hidden.
 */
export function AppSidebar() {
  const { units, moleculeTypes } = getNavItems();
  const usedUnits = units.filter((unit) => unit.count > 0);
  const hasWorksheets = getWorksheets().length > 0;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg" tooltip={SITE_NAME}>
              <Link href="/" aria-label={`${SITE_NAME} home`}>
                {/* Collapsed rail shows the square mark; expanded shows the wordmark. */}
                <BrandMark className="hidden group-data-[collapsible=icon]:flex" />
                <span className="grid flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
                  <BrandLogo />
                  <span className="truncate text-xs text-sidebar-foreground/60">
                    Biology review library
                  </span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Library</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarNavLink href="/" label="Home">
                  <LayoutDashboard aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarNavLink href="/all/" label="All entries">
                  <Library aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarNavLink href="/concepts/" label="Concepts">
                  <FlaskConical aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarNavLink href="/molecules/" label="Molecules">
                  <Atom aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarNavLink href="/case-studies/" label="Case studies">
                  <Leaf aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Review</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarNavLink href="/flashcards/" label="Flashcards">
                  <Sparkles aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
              {hasWorksheets ? (
                <SidebarMenuItem>
                  <SidebarNavLink href="/resources/practice/" label="Practice">
                    <NotebookPen aria-hidden />
                  </SidebarNavLink>
                </SidebarMenuItem>
              ) : null}
              <SidebarMenuItem>
                <SidebarNavLink href="/bookmarks/" label="Bookmarks">
                  <Bookmark aria-hidden />
                </SidebarNavLink>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {usedUnits.length > 0 ? (
          <Collapsible defaultOpen className="group/units">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger>
                  Units
                  <ChevronDown
                    className="ml-auto transition-transform group-data-[state=open]/units:rotate-180"
                    aria-hidden
                  />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <CollapsibleContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarNavLink href="/units/" label="All units" size="sm">
                        <Layers aria-hidden />
                      </SidebarNavLink>
                    </SidebarMenuItem>
                    {usedUnits.map((unit) => (
                      <SidebarMenuItem key={unit.id}>
                        <SidebarNavLink
                          href={unit.href}
                          label={unit.label}
                          badge={unit.count}
                          size="sm"
                        >
                          <Shapes aria-hidden />
                        </SidebarNavLink>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </CollapsibleContent>
              </SidebarGroupContent>
            </SidebarGroup>
          </Collapsible>
        ) : null}

        {moleculeTypes.length > 0 ? (
          <Collapsible className="group/mtypes">
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger>
                  Molecule types
                  <ChevronDown
                    className="ml-auto transition-transform group-data-[state=open]/mtypes:rotate-180"
                    aria-hidden
                  />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <CollapsibleContent>
                  <SidebarMenu>
                    {moleculeTypes.map((type) => (
                      <SidebarMenuItem key={type.id}>
                        <SidebarNavLink
                          href={type.href}
                          label={type.label}
                          badge={type.count}
                          size="sm"
                        >
                          <Atom aria-hidden />
                        </SidebarNavLink>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </CollapsibleContent>
              </SidebarGroupContent>
            </SidebarGroup>
          </Collapsible>
        ) : null}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {/*
            Docs sits immediately above Resources: both are "look something up"
            destinations rather than part of the review loop, and the docs are
            the more specific of the two. It points at the standalone `/docs/*`
            surface — see `components/docs/docs-shell.tsx`.
          */}
          <SidebarMenuItem>
            <SidebarNavLink href="/docs/" label="Docs">
              <BookText aria-hidden />
            </SidebarNavLink>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarNavLink href="/resources/" label="Resources">
              <BookOpen aria-hidden />
            </SidebarNavLink>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarNavLink href="/support/faq/" label="Help">
              <CircleHelp aria-hidden />
            </SidebarNavLink>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarNavLink href="/support/" label="Contact">
              <Mail aria-hidden />
            </SidebarNavLink>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
