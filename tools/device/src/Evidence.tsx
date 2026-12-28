import type React from "react";
import { useEffect, useState } from "react";
import { AppState, Linking, ScrollView, Text } from "react-native";
import { runCase } from "src/cases/runCase";
import { readEvents } from "src/journal/readEvents";
import { record } from "src/journal/record";
import type { Wake } from "src/shift/Wake";

const PREFIX = "shift-evidence://case/";
const REFRESH = 1000;
const SHOWN = 60;

type EvidenceProps = {
  wake: Wake;
};

/** Shows the journal, and runs the case that a `shift-evidence://case/<name>` link names. */
export const Evidence: React.FunctionComponent<EvidenceProps> = ({ wake }) => {
  const [events, setEvents] = useState(readEvents);

  useEffect(() => {
    record("mounted", { appState: AppState.currentState });

    const open = (url: string | null) => {
      if (url === null || !url.startsWith(PREFIX)) {
        return;
      }

      runCase(url.slice(PREFIX.length), wake).catch((error: Error) =>
        record("case-lost", { message: error.message }),
      );
    };

    Linking.getInitialURL()
      .then(open)
      .catch((error: Error) => record("link-lost", { message: error.message }));

    const subscription = Linking.addEventListener("url", ({ url }) =>
      open(url),
    );

    const timer = setInterval(() => setEvents(readEvents()), REFRESH);

    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [wake]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 64 }}>
      <Text style={{ fontSize: 20, fontWeight: "600", marginBottom: 12 }}>
        Shift evidence
      </Text>
      {events
        .slice(-SHOWN)
        .reverse()
        .map(({ at, name, data }, index) => (
          <Text key={index} style={{ fontSize: 11, marginBottom: 6 }}>
            {at.slice(11, 19)} {name} {JSON.stringify(data).slice(0, 160)}
          </Text>
        ))}
    </ScrollView>
  );
};
