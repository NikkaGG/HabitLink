import "@fontsource-variable/inter";
import "./ui.css";

import Script from "next/script";
export const metadata = { title: process.env.NEXT_PUBLIC_NAME || "Tandem" };
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#141414",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {(process.env.NODE_ENV === "production" || process.env.BOT_TOKEN) && (
          <Script src="https://telegram.org/js/telegram-web-app.js?65" strategy="beforeInteractive" />
        )}
        {children}
      </body>
    </html>
  );
}
