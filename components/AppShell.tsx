"use client";

import NextLink from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { LinkProvider, Link } from "@astryxdesign/core/Link";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { TopNav, TopNavHeading, TopNavItem } from "@astryxdesign/core/TopNav";
import { VStack, HStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { themes, defaultThemeSlug } from "@/astryx-themes";
import NavIndicator from "@/components/motion/NavIndicator";
import PressKeys from "@/components/motion/PressKeys";
import { WardrobeProvider } from "@/components/WardrobeProvider";

export const REPO_URL = "https://github.com/igargouri10/wardrobe-app";

const NAV = [
  { href: "/today", label: "Today" },
  { href: "/try-on", label: "Try on" },
  { href: "/week", label: "This week" },
  { href: "/wardrobe", label: "My wardrobe" },
  { href: "/profile", label: "My measurements" },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  return (
    <Theme theme={themes[defaultThemeSlug]}>
      <LinkProvider component={NextLink}>
        <WardrobeProvider>
          <PressKeys />
          <a className="skip-link" href="#main">Skip to main content</a>
          <Layout
            height="auto"
            contentWidth={1100}
            header={
              <TopNav
                label="Main"
                heading={<TopNavHeading heading="Wardrobe" headingHref="/" />}
                startContent={
                  <NavIndicator current={path}>
                    {NAV.map((n) => (
                      <TopNavItem key={n.href} label={n.label} href={n.href} isSelected={path.startsWith(n.href)} />
                    ))}
                  </NavIndicator>
                }
              />
            }
            content={
              <LayoutContent role="main" label="Main content" padding={6} isScrollable={false}>
                <span id="main" tabIndex={-1} />
                {children}
              </LayoutContent>
            }
            footer={
              <LayoutContent padding={6} isScrollable={false} label="Site footer">
                <VStack gap={2}>
                  <Text type="supporting" color="secondary">
                    A portfolio project by Ismail Gargouri. Your wardrobe and measurements stay in your browser.
                  </Text>
                  <HStack gap={4}>
                    <Link href="/privacy">Privacy</Link>
                    <Link href={REPO_URL}>Source code</Link>
                  </HStack>
                </VStack>
              </LayoutContent>
            }
          />
        </WardrobeProvider>
      </LinkProvider>
    </Theme>
  );
}
