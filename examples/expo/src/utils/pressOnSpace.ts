type KeyEvent = { key: string; preventDefault: () => void };

/** react-native-web activates a switch or a radio with Enter only. This adds the Space key the platform expects; native ignores key events. */
export const pressOnSpace = (onPress: () => void) => ({
  onKeyDown: (event: KeyEvent) => {
    if (event.key !== " ") {
      return;
    }

    event.preventDefault();
    onPress();
  },
});
