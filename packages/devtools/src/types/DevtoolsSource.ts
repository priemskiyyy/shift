import type {
  ObservableValue,
  Observed,
  JobPage,
  BackgroundReport,
  DiagnosticEvent,
} from "@priemskiyyy/shift";

export type DevtoolsSource = {
  query: (options: { limit: number; order: "newest" }) => ObservableValue<
    Observed<JobPage>
  > & {
    read: () => Promise<Observed<JobPage>>;
  };
  background: { status: ObservableValue<BackgroundReport> };
  diagnostics: {
    get: () => DiagnosticEvent[];
    subscribe: (listener: () => void) => () => void;
  };
};
