# Shift Dispatch (Expo)

The Expo app of the [examples](../README.md): one page that walks through what Shift guarantees, with a lab that breaks things on purpose. Native builds use `@priemskiyyy/shift-expo-sqlite` for durable storage, `@priemskiyyy/shift-expo-background-task` for OS wakes and Reach over NetInfo for the network. Styling is Tailwind through Uniwind, with class-variance-authority recipes.

## How it fits together

| File                              | Role                                                                                                  |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `index.tsx`                       | Creates the first Shift at bundle entry, so a background wake can run before React mounts             |
| `src/Application.tsx`             | The page: sections, the reducer, and the restart that disposes one Shift and creates the next         |
| `src/shift/createDispatch.ts`     | The native Shift: SQLite storage, background task, Reach over NetInfo behind the lab's offline switch |
| `src/shift/createDispatch.web.ts` | The web twin: an in-memory queue, Reach over the browser and no scheduler, picked by Metro on the web |
| `src/state/`                      | What the app itself remembers: the crew, the receipt, the hint, the restart count and its own events  |
| `src/components/`                 | One folder per component: cards for each section, and the small pieces they share                     |
| [`../shared`](../shared)          | The tasks, the simulated server, the lab, the crew session and the words on screen                    |

Icons are imported one by one from `phosphor-react-native/src/icons/<Name>`, with `tsconfig.json` mapping those paths to the package's declarations. The package barrel makes Metro bundle every icon it has, which more than triples the native bundle. `src/iconImports.test.ts` guards it.

The simulated server and the lab clock live at module scope, so **Kill the app** restarts the app but not the world: the server still remembers what it applied.
