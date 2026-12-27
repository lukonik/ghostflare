import { test } from "vitest";
import { compareReplies } from "../reply-comparison";

test(
  "A second subscriber cancels and sends a first reply by pointer or keyboard",
  { timeout: 150_000 },
  () => compareReplies(2812),
);
