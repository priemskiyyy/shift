import { MESSAGE_TEXT_LIMIT } from "src/utils/constants/limits";

/** Keeps caller-chosen text, such as an object key, from stretching an error message. */
export const limitText = (text: string) => {
  if (text.length <= MESSAGE_TEXT_LIMIT) {
    return text;
  }

  return `${text.slice(0, MESSAGE_TEXT_LIMIT)}...`;
};
