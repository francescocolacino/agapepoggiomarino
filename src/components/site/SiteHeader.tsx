import Link from "next/link";
import type { SiteSettingsView } from "@/server/services/settings";
import { MainNav } from "./MainNav";

export function SiteHeader({ settings }: { settings: SiteSettingsView }) {
  return (
    <header className="site-header">
      <div className="container bar">
        <Link href="/" className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo originale, file statico ritagliato */}
          <img src="/brand/logo-agape.webp" width={694} height={410} alt={`${settings.displayName} – Home`} />
        </Link>
        <MainNav instagramUrl={settings.instagramUrl} />
      </div>
    </header>
  );
}
