import { Bricolage_Grotesque, Figtree } from "next/font/google";

/** I caratteri sono scaricati durante la build e serviti dal sito: il browser dei visitatori non contatta Google. */
const body = Figtree({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-body" });
const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-display" });

export const fontVariables = `${body.variable} ${display.variable}`;
