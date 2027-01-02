import { recordRecommendationClick } from "@ghostflare/database";
import { failure, originError } from "../auth/http";
import { empty, readMemberSession, type Members } from "./session";

export async function recommendationClick(ctx: Members, id: string) {
  const error = originError(ctx.request, ctx.origin);
  if (error) return error;
  if (!/^[a-f0-9]{24}$/i.test(id))
    return failure(422, "ValidationError", "Validation (matches) failed for id", {
      context: "undefined.id",
    });

  // This public event takes no body fields. Only a verified member session
  // can identify the reader, even when the visitor also has a staff session.
  const current = await readMemberSession(ctx);
  const saved = await recordRecommendationClick(
    ctx.env.DB,
    id,
    current && { uuid: current.user.id, sessionId: current.session.id },
  );
  return saved
    ? empty()
    : failure(404, "NotFoundError", "Recommendation with id " + id + " not found");
}
