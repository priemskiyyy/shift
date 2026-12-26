import type React from "react";
import { useReducer, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ShiftProvider } from "@priemskiyyy/shift-react";
import type { Crew } from "example-shared";
import type { Answer } from "src/state/Answer";
import { Banner } from "src/components/Banner/Banner";
import { BreakCard } from "src/components/BreakCard/BreakCard";
import { DeliveryCard } from "src/components/DeliveryCard/DeliveryCard";
import { DispatchStarter } from "src/components/DispatchStarter/DispatchStarter";
import { Header } from "src/components/Header/Header";
import { Hero } from "src/components/Hero/Hero";
import { ReceiptCard } from "src/components/ReceiptCard/ReceiptCard";
import { RestartOverlay } from "src/components/RestartOverlay/RestartOverlay";
import { Screen } from "src/components/Screen/Screen";
import { SendCard } from "src/components/SendCard/SendCard";
import { Section } from "src/components/Section/Section";
import { ServerLogCard } from "src/components/ServerLogCard/ServerLogCard";
import { TimelineCard } from "src/components/TimelineCard/TimelineCard";
import { createDispatch } from "src/shift/createDispatch";
import type { Dispatch } from "src/shift/Dispatch";
import "src/shift/Register";
import { applicationReducer } from "src/state/applicationReducer";
import { initialApplicationState } from "src/state/initialApplicationState";
import { pause } from "src/utils/pause";
import "src/global.css";

// Long enough to see the app die and come back.
const RESTART_PAUSE = 1200;

// Wide enough for the lab to sit beside the app. Measured here, not with responsive classes, so a phone and a browser agree.
const WIDE_LAYOUT = 1024;

type ApplicationProps = {
  initial: Dispatch;
};

export const Application: React.FunctionComponent<ApplicationProps> = ({
  initial,
}) => {
  const [dispatch, setDispatch] = useState(initial);
  const [state, act] = useReducer(applicationReducer, initialApplicationState);
  const wide = useWindowDimensions().width >= WIDE_LAYOUT;

  const handleFailure = (message: string) => act({ type: "FAILED", message });

  const handleCrewSelect = (crew: Crew) => {
    dispatch.session
      .activate(crew)
      .then((value) => act({ type: "CREW_SELECTED", crew: value }))
      .catch((failure: Error) => handleFailure(failure.message));
  };

  const handleAnswer = (
    subject: "report" | "photo",
    answer: Answer,
    saved: string,
  ) => act({ type: "ANSWER_RECORDED", subject, answer, saved });

  const handleKillPress = () => {
    act({ type: "RESTART_STARTED" });
    dispatch
      .dispose()
      .then(() => pause(RESTART_PAUSE))
      .then(() => {
        const restarted = createDispatch();

        setDispatch(restarted);
        act({
          type: "RESTART_FINISHED",
          entry: {
            id: `restart-${state.restarts}`,
            at: restarted.clock.runtime.now(),
            tone: "info",
            label: "App restarted: jobs reloaded from storage",
          },
        });
      })
      .catch((failure: Error) => handleFailure(failure.message));
  };

  return (
    <SafeAreaProvider>
      <ShiftProvider shift={dispatch.jobs}>
        <Screen className="flex-1 bg-zinc-50 dark:bg-zinc-950">
          <StatusBar style="auto" />
          <DispatchStarter dispatch={dispatch} onAction={act} />
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerClassName="mx-auto w-full max-w-6xl gap-8 p-4"
            keyboardShouldPersistTaps="handled"
          >
            <Header mode={dispatch.mode} wide={wide} />
            <Hero receipt={state.receipt} restarts={state.restarts} />
            {state.failure === null ? null : (
              <Banner
                tone="danger"
                message={state.failure}
                onDismissPress={() => act({ type: "FAILURE_DISMISSED" })}
              />
            )}
            <View className={wide ? "flex-row items-start gap-8" : "gap-8"}>
              <View className={wide ? "flex-1 gap-8" : "gap-8"}>
                <Section
                  title="1. Send a report"
                  hint="Submit a report, then switch to Grace while it runs: Ada's session ends and her job is cancelled."
                >
                  <SendCard
                    crew={state.crew}
                    hint={state.hint}
                    photos={state.photos}
                    onCrewSelect={handleCrewSelect}
                    onAnswer={handleAnswer}
                    onFailure={handleFailure}
                  />
                  <ReceiptCard receipt={state.receipt} />
                </Section>
              </View>
              <View className={wide ? "w-96 shrink-0 gap-8" : "gap-8"}>
                <Section
                  title="2. Break it"
                  hint="Flip a switch while a report runs, then watch its job in section 1 and what the server saw."
                >
                  <BreakCard
                    api={dispatch.api}
                    clock={dispatch.clock}
                    restarting={state.restarting}
                    onKillPress={handleKillPress}
                    onClockSkipped={(entry) =>
                      act({ type: "CLOCK_SKIPPED", entry })
                    }
                  />
                  <ServerLogCard api={dispatch.api} />
                </Section>
              </View>
            </View>
            <Section
              title="3. Watch it happen"
              hint="Run now, then read when each job was queued and settled, newest first."
            >
              <TimelineCard events={state.events} onFailure={handleFailure} />
            </Section>
            <Section
              title="4. See how Shift delivers"
              hint="Put the app in the background: foreground work pauses and the OS decides when to wake it (device only)."
            >
              <DeliveryCard mode={dispatch.mode} onFailure={handleFailure} />
            </Section>
          </ScrollView>
          {state.restarting ? <RestartOverlay /> : null}
        </Screen>
      </ShiftProvider>
    </SafeAreaProvider>
  );
};
