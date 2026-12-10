import type { Metadata } from "next";
import "@fontsource/pixelify-sans/400.css";
import "./globals.css";
import "./theme-light.css";
import { DEFAULT_THEME, themeScript } from "@/lib/client/theme";

export const metadata: Metadata = {
  title: "yield0r: find where your Solana coins earn more",
  description: "Find where your Solana coins earn more. Maxx them with one approval.",
};

// Runs before the first paint so a visitor never sees the wrong colours flash. The theme is the saved
// choice, otherwise light, the same as the server HTML. The script also adds the theme colour meta from
// the page ground in the CSS, so no colour is written here. Motion stops through prefers-reduced-motion.
const firstPaint = themeScript;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" data-theme={DEFAULT_THEME} suppressHydrationWarning>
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
