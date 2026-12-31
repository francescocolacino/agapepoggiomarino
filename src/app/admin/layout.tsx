import type { Metadata } from "next";

/** Area riservata: mai indicizzata (anche X-Robots-Tag in next.config.ts e Disallow in robots.ts). */
export const metadata: Metadata = {
  title: { default: "Area amministrativa", template: "%s · Area amministrativa" },
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  return <div className="admin-body">{children}</div>;
}
