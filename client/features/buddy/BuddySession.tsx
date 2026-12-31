import React, { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { useUser } from "@/hooks/useRedux";
import { sessionGeneration } from "@/utils/session";
import { deviceRuntime } from "./device-runtime";
import { createBuddyProvider } from "./provider";
import { createChatGptProvider } from "./chatgpt-provider";
import { isBuddyTabEnabled } from "./config";
import { nativeBuddyAuth } from "./native-auth";
import { currentBuddyMonth, useBuddy } from "./use-buddy";

type Period = ReturnType<typeof currentBuddyMonth>;
type BuddySession = ReturnType<typeof useBuddy> & { monthLabel: string };

const BuddyContext = createContext<BuddySession | null>(null);

export function useBuddySession() {
  return useContext(BuddyContext);
}

function ActiveSession({ owner, generation, period, children }: {
  owner: string;
  generation: number;
  period: Period;
  children: ReactNode;
}) {
  const provider = useMemo(() => createBuddyProvider(
    owner, generation, createChatGptProvider(owner, generation), deviceRuntime,
  ), [owner, generation]);
  const buddy = useBuddy(provider, generation, period);
  const monthLabel = new Date(Date.UTC(period.currentYear, period.currentMonth)).toLocaleDateString(
    undefined, { month: "long", year: "numeric", timeZone: "UTC" },
  );

  return <BuddyContext.Provider value={{ ...buddy, monthLabel }}>{children}</BuddyContext.Provider>;
}

export default function BuddySessionProvider({ children }: { children: ReactNode }) {
  const owner = useUser()?.id;
  const generation = sessionGeneration();
  const [period, setPeriod] = useState(currentBuddyMonth);

  useEffect(() => {
    if (!isBuddyTabEnabled || !nativeBuddyAuth || !owner) return;
    const update = () => setPeriod(previous => {
      const next = currentBuddyMonth();
      return previous.currentMonth === next.currentMonth && previous.currentYear === next.currentYear ? previous : next;
    });
    const timer = setInterval(update, 30_000);
    const listener = AppState.addEventListener("change", status => {
      if (status === "active") update();
    });
    return () => { clearInterval(timer); listener.remove(); };
  }, [owner]);

  if (!isBuddyTabEnabled || !nativeBuddyAuth || !owner) return children;

  return (
    <ActiveSession owner={owner} generation={generation} period={period}
      key={`${owner}-${generation}`}>
      {children}
    </ActiveSession>
  );
}
