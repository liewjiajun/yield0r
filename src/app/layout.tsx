import type { Metadata, Viewport } from "next";
import "@fontsource/pixelify-sans/400.css";
import "./globals.css";
import { STILL_KEY } from "@/lib/client/still";

export const metadata: Metadata = {
  title: "yield0r: find where your Solana coins earn more",
  description: "Find where your Solana coins earn more. Move them with one approval.",
};

export const viewport: Viewport = {
  themeColor: "#000033",
};

// Runs before the first paint so a visitor who stopped the animations never sees them start.
const stillScript = `try{if(localStorage.getItem(${JSON.stringify(STILL_KEY)})==="1")document.documentElement.setAttribute("data-still","")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: stillScript }} />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to the rates
        </a>
        {children}
      </body>
    </html>
  );
}
