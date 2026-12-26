import type React from "react";
import type { Dispatch as ReactDispatch } from "react";
import { useEffect } from "react";
import type { Dispatch } from "src/shift/Dispatch";
import type { ApplicationAction } from "src/state/ApplicationAction";

type DispatchStarterProps = {
  dispatch: Dispatch;
  onAction: ReactDispatch<ApplicationAction>;
};

/** Starts the Shift and restores the crew session, then picks Ada the first time so the first press just works. Renders nothing. */
export const DispatchStarter: React.FunctionComponent<DispatchStarterProps> = ({
  dispatch,
  onAction,
}) => {
  useEffect(() => {
    let active = true;

    // Starting and restoring are independent: a scheduler that cannot be read must not hide the crew.
    dispatch.start().catch((failure: Error) => {
      if (active) {
        onAction({ type: "FAILED", message: failure.message });
      }
    });

    dispatch.session
      .restore()
      .then((crew) => crew ?? dispatch.session.activate("ada"))
      .then((crew) => {
        if (active) {
          onAction({ type: "SESSION_RESTORED", crew });
        }
      })
      .catch((failure: Error) => {
        if (active) {
          onAction({ type: "FAILED", message: failure.message });
        }
      });

    return () => {
      active = false;
    };
  }, [dispatch, onAction]);

  return null;
};
