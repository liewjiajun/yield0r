import type { Metadata, Viewport } from "next";
import "@fontsource/pixelify-sans/400.css";
import "./globals.css";
import "./theme-light.css";
import { STILL_KEY } from "@/lib/client/still";
import { themeScript } from "@/lib/client/theme";

export const metadata: Metadata = {
  title: "yield0r: find where your Solana coins earn more",
  description: "Find where your Solana coins earn more. Move them with one approval.",
};

// The dark ground. In the light theme the switch sets this to the page ground it reads from the CSS.
export const viewport: Viewport = {
  themeColor: "#000033",
};

// Runs before the first paint so a visitor who stopped the animations never sees them start, and
// never sees the wrong colours flash. The theme is the saved choice, otherwise the system's.
const stillScript = `try{if(localStorage.getItem(${JSON.stringify(STILL_KEY)})==="1")document.documentElement.setAttribute("data-still","")}catch(e){}`;
const firstPaint = `${stillScript}${themeScript}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: firstPaint }} />
      </head>
      <body>
        <a className="skip" href="#compare-rates">
          Skip to the rates
        </a>
        {children}
      </body>
    </html>
  );
}
