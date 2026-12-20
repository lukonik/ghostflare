// Ghost keeps an expired restriction until staff explicitly enable
// commenting. The effective permission is recomputed on each read.
export function commentingState(reason: string | null, until: string | null) {
  return {
    can_comment: reason === null || (until !== null && Date.parse(until) <= Date.now()),
    commenting: {
      disabled: reason !== null,
      disabled_reason: reason,
      disabled_until: until,
    },
  };
}

export type CommentingState = ReturnType<typeof commentingState>;
