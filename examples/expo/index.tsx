import { registerRootComponent } from "expo";
import { Application } from "src/Application";
import { createDispatch } from "src/shift/createDispatch";

// The native task must be defined at bundle entry so a background wake can run without React.
const initial = createDispatch();

registerRootComponent(() => <Application initial={initial} />);
