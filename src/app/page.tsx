import { Providers } from "@/components/app/Providers";
import { App } from "@/components/app/App";

// The shell is static. Rates and wallets are fetched in the browser after the page loads.
export default function Home() {
  return (
    <Providers>
      <App />
    </Providers>
  );
}
