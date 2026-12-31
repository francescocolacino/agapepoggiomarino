import { NextResponse, type NextRequest } from "next/server";

/**
 * Content Security Policy con nonce generato a ogni richiesta.
 * Next.js legge il nonce dall'intestazione della richiesta e lo applica ai propri script.
 * Gli stili restano 'unsafe-inline' (attributi style di React): nessun nonce in style-src,
 * altrimenti i browser ignorerebbero 'unsafe-inline'.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const httpsSite = (process.env.PUBLIC_URL ?? "").startsWith("https://");

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (httpsSite) directives.push("upgrade-insecure-requests");
  const csp = directives.join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  // Percorso richiesto: se serve l'accesso, dopo il login si torna qui (sovrascritto sempre: non viene dal client).
  requestHeaders.set("x-agape-path", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pagine HTML: esclusi API, file statici, immagini servite da /media e icone.
      source: "/((?!api|_next/static|_next/image|media/|brand/|noscript\\.css|icon\\.png|apple-icon\\.png|robots\\.txt|sitemap\\.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
