import React, { createContext, useContext, useDeferredValue, useMemo, useState } from "react";
import "@rainbow-me/rainbowkit/styles.css";
import {
  RainbowKitProvider,
  lightTheme,
  type AvatarComponent,
} from "@rainbow-me/rainbowkit";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Shield } from "lucide-react";
import { Toaster } from "sonner";
import { config } from "@/lib/wagmi";
import { translations, type Language } from "@/lib/translations";
import { TooltipProvider } from "@/components/ui/tooltip";

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (typeof translations)[Language];
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: "id",
  setLang: () => {},
  t: translations.id,
});

export const useLanguage = () => useContext(LanguageContext);

const queryClient = new QueryClient();

const CustomAvatar: AvatarComponent = ({ address, ensImage, size }) => {
  if (ensImage) {
    return (
      <img
        src={ensImage}
        width={size}
        height={size}
        className="rounded-full object-cover"
        alt={address}
      />
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className="flex items-center justify-center rounded-full border border-[#E5E0D5] bg-[#1C1B18] text-[#F5F3EE]"
    >
      <Shield className="size-1/2 stroke-[1.5]" />
    </div>
  );
};

function LanguageAndRainbowLayer({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("iv_lang");
      if (saved === "en" || saved === "id") return saved;
    }
    return "id";
  });

  const setLang = (next: Language) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      localStorage.setItem("iv_lang", next);
    }
  };

  const t = translations[lang];
  const deferredLang = useDeferredValue(lang);

  const rkTheme = useMemo(
    () =>
      lightTheme({
        accentColor: "#1C1B18",
        accentColorForeground: "#F5F3EE",
        borderRadius: "large",
        overlayBlur: "small",
        fontStack: "system",
      }),
    []
  );

  const rkAppInfo = useMemo(
    () => ({
      appName: "Inheritance Vault",
      learnMoreUrl:
        deferredLang === "id"
          ? "https://ethereum.org/id/wallets/"
          : "https://ethereum.org/wallets/",
    }),
    [deferredLang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      <RainbowKitProvider
        appInfo={rkAppInfo}
        locale={deferredLang === "id" ? "id-ID" : "en-US"}
        modalSize="compact"
        avatar={CustomAvatar}
        theme={rkTheme}
      >
        <TooltipProvider>
          {children}
          <Toaster
            theme="light"
            position="bottom-right"
            toastOptions={{
              classNames: {
                toast:
                  "border border-[#E5E0D5] bg-white text-[#1C1B18] shadow-[0_8px_28px_rgba(28,27,24,0.08)] rounded-2xl",
              },
            }}
          />
        </TooltipProvider>
      </RainbowKitProvider>
    </LanguageContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <LanguageAndRainbowLayer>{children}</LanguageAndRainbowLayer>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
